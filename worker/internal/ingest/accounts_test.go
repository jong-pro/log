package ingest

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/joshk0/anyriichi/worker/internal/dbtest"
	"github.com/joshk0/anyriichi/worker/internal/queue"
	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

const (
	userA = "00000000-0000-0000-0000-00000000000a"
	userB = "00000000-0000-0000-0000-00000000000b"
)

// asUser runs fn in a transaction as a signed-in Supabase user (auth.uid() = id, role authenticated).
func asUser(t *testing.T, pool *pgxpool.Pool, id string, fn func(tx pgx.Tx) error) error {
	t.Helper()
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "select set_config('request.jwt.claim.sub', $1, true)", id); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "set local role authenticated"); err != nil {
		t.Fatal(err)
	}
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func newUsers(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	for _, u := range []string{userA, userB} {
		if _, err := pool.Exec(context.Background(), "insert into auth.users (id) values ($1)", u); err != nil {
			t.Fatal(err)
		}
	}
}

func TestProfileCreatedWithPublicDefault(t *testing.T) {
	pool := dbtest.New(t)
	newUsers(t, pool)
	var vis string
	err := asUser(t, pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), "select log_visibility from public.profiles").Scan(&vis)
	})
	if err != nil || vis != "public" {
		t.Fatalf("vis=%q err=%v", vis, err)
	}
	// Only own profile is visible; only allowed columns are updatable.
	var n int
	_ = asUser(t, pool, userB, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), "select count(*) from public.profiles").Scan(&n)
	})
	if n != 1 {
		t.Errorf("user sees %d profiles", n)
	}
	err = asUser(t, pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), "update public.profiles set created_at = now()")
		return err
	})
	if err == nil {
		t.Error("created_at should not be updatable")
	}
}

func TestClaimAndSubmit(t *testing.T) {
	pool := dbtest.New(t)
	newUsers(t, pool)
	ctx := context.Background()
	err := asUser(t, pool, userA, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')"); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice2')") // replaces the unverified claim
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := asUser(t, pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'NoName')")
		return err
	}); err == nil {
		t.Error("claiming Tenhou's guest name NoName should fail")
	}
	var claims int
	var name, status string
	_ = pool.QueryRow(ctx, `select count(*) over (), p.platform_key, c.status from player_claims c join players p on p.id = c.player_id`).Scan(&claims, &name, &status)
	if claims != 1 || name != "Alice2" || status != "unverified" {
		t.Errorf("claims=%d name=%s status=%s", claims, name, status)
	}

	var got []string
	err = asUser(t, pool, userA, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, "select log_id || ':' || status from public.submit_logs($1)",
			[]string{logID, logID, "bogus"})
		if err != nil {
			return err
		}
		got, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 3 || got[0] != logID+":queued" || got[1] != logID+":duplicate" || got[2] != "bogus:invalid" {
		t.Errorf("submit: %v", got)
	}
	var jobs int
	_ = pool.QueryRow(ctx, "select count(*) from queue.jobs where kind = 'tenhou.log'").Scan(&jobs)
	if jobs != 1 {
		t.Errorf("jobs = %d", jobs)
	}
	// A submission is only visible to its owner.
	var mine, theirs int
	_ = asUser(t, pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select count(*) from public.my_log_submissions()").Scan(&mine)
	})
	_ = asUser(t, pool, userB, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select count(*) from public.my_log_submissions()").Scan(&theirs)
	})
	if mine != 1 || theirs != 0 {
		t.Errorf("mine=%d theirs=%d", mine, theirs)
	}
}

type fakeNamer map[string]string

func (f fakeNamer) AccountName(_ context.Context, id string) (string, error) {
	if n, ok := f[id]; ok {
		return n, nil
	}
	return "", &tenhou.LoginRejectedError{Code: "1001"}
}

func TestTenhouIDVerification(t *testing.T) {
	pool := dbtest.New(t)
	newUsers(t, pool)
	ctx := context.Background()
	const goodID, badID = "ID0123ABCD-abcdefgh", "ID9999ABCD-abcdefgh"
	v := NewTenhouIDVerifier(pool, fakeNamer{goodID: "Alice"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	request := func(user, id string) int64 {
		var rid int64
		if err := asUser(t, pool, user, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, "select public.request_tenhou_id_verification($1)", id).Scan(&rid)
		}); err != nil {
			t.Fatal(err)
		}
		return rid
	}
	run := func(rid int64) {
		payload, _ := json.Marshal(verifyPayload{RequestID: rid})
		_ = v.Handle(ctx, queue.Job{Payload: payload})
	}
	status := func(user string, rid int64) (s string, e, n *string) {
		_ = asUser(t, pool, user, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, "select status, error, player_name from public.tenhou_id_verification_status($1)", rid).Scan(&s, &e, &n)
		})
		return
	}

	// B first claims Alice by name and gets verified another way; A's ID proof then revokes it.
	_ = asUser(t, pool, userB, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
		return err
	})
	_, _ = pool.Exec(ctx, "update player_claims set status = 'verified', method = 'log_count'")

	rid := request(userA, goodID)
	run(rid)
	s, e, n := status(userA, rid)
	if s != "verified" || e != nil || n == nil || *n != "Alice" {
		t.Fatalf("status=%s err=%v name=%v", s, e, n)
	}
	var stored *string
	_ = pool.QueryRow(ctx, "select tenhou_id from private.tenhou_id_verifications where id = $1", rid).Scan(&stored)
	if stored != nil {
		t.Error("tenhou id not erased")
	}
	var aStatus, bStatus string
	_ = pool.QueryRow(ctx, "select status from player_claims where user_id = $1", userA).Scan(&aStatus)
	_ = pool.QueryRow(ctx, "select status from player_claims where user_id = $1", userB).Scan(&bStatus)
	if aStatus != "verified" || bStatus != "revoked" {
		t.Errorf("A=%s B=%s", aStatus, bStatus)
	}
	// Someone else can't read A's request.
	if s, _, _ := status(userB, rid); s != "" {
		t.Errorf("B can see A's request: %s", s)
	}

	rid = request(userA, badID)
	run(rid)
	if s, e, _ := status(userA, rid); s != "failed" || e == nil || *e != verifyErrRejected {
		t.Fatalf("bad id: status=%s err=%v", s, e)
	}
	_ = pool.QueryRow(ctx, "select tenhou_id from private.tenhou_id_verifications where id = $1", rid).Scan(&stored)
	if stored != nil {
		t.Error("failed attempt: tenhou id not erased")
	}
	// Logged in elsewhere (ERR 1004) gets its own message.
	v.login = loggedIn{}
	rid = request(userA, goodID)
	run(rid)
	if s, e, _ := status(userA, rid); s != "failed" || e == nil || *e != verifyErrLoggedIn {
		t.Fatalf("logged in: status=%s err=%v", s, e)
	}
	// Malformed ids are refused before anything is stored.
	err := asUser(t, pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.request_tenhou_id_verification('hello')")
		return err
	})
	if err == nil {
		t.Error("malformed id accepted")
	}
}

type loggedIn struct{}

func (loggedIn) AccountName(context.Context, string) (string, error) {
	return "", &tenhou.LoginRejectedError{Code: tenhouErrLoggedIn}
}
