package ingest

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/joshk0/anyriichi/worker/internal/queue"
)

// public.tenhou_log_links: per-page log visibility (D-057, D-051, D-029).
func TestTenhouLogLinksVisibility(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	var alice, game int64
	if err := ing.pool.QueryRow(ctx, `select gp.player_id, gp.game_id from game_participants gp
		join games g on g.id = gp.game_id where gp.name = 'Alice' and g.has_full_log`).Scan(&alice, &game); err != nil {
		t.Fatal(err)
	}
	// links returns the log ids viewer ("" = anonymous) can reach from Alice's page.
	links := func(viewer string) []string {
		t.Helper()
		tx, err := ing.pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		role := "anon"
		if viewer != "" {
			role = "authenticated"
			if _, err := tx.Exec(ctx, "select set_config('request.jwt.claim.sub', $1, true)", viewer); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := tx.Exec(ctx, "set local role "+role); err != nil {
			t.Fatal(err)
		}
		rows, err := tx.Query(ctx, "select log_id, seat from public.tenhou_log_links($1, $2)", alice, []int64{game})
		if err != nil {
			t.Fatal(err)
		}
		type link struct {
			LogID string
			Seat  *int16
		}
		got, err := pgx.CollectRows(rows, pgx.RowToStructByPos[link])
		if err != nil {
			t.Fatal(err)
		}
		ids := make([]string, len(got))
		for i, l := range got {
			if l.Seat == nil {
				t.Errorf("log %s has no seat", l.LogID)
			}
			ids[i] = l.LogID
		}
		return ids
	}
	check := func(step, viewer string, want int) {
		t.Helper()
		if got := links(viewer); len(got) != want || (want == 1 && got[0] != logID) {
			t.Errorf("%s: viewer %q got %v, want %d link(s)", step, viewer, got, want)
		}
	}

	check("unclaimed", "", 0)
	check("unclaimed", userA, 0)

	// An unverified claim gives the claimant access only, even with Public visibility.
	if _, err := ing.pool.Exec(ctx, "insert into public.player_claims (user_id, player_id, platform) values ($1, $2, 'tenhou')", userA, alice); err != nil {
		t.Fatal(err)
	}
	check("unverified", userA, 1)
	check("unverified", userB, 0)
	check("unverified", "", 0)

	// Verified + Public (the default): everyone.
	if _, err := ing.pool.Exec(ctx, "update public.player_claims set status = 'verified' where user_id = $1", userA); err != nil {
		t.Fatal(err)
	}
	check("verified public", "", 1)
	check("verified public", userB, 1)

	// Private: the owner only.
	if _, err := ing.pool.Exec(ctx, "update public.profiles set log_visibility = 'private' where user_id = $1", userA); err != nil {
		t.Fatal(err)
	}
	check("private", "", 0)
	check("private", userB, 0)
	check("private", userA, 1)
}

// Settings (#32): log-count verification (D-011, D-022), my_tenhou_link, unlink_player.
func TestLogCountVerificationAndUnlink(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	for _, u := range []string{userA, userB} { // A claims first, so A wins a tie
		if err := asUser(t, ing.pool, u, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select * from public.submit_logs($1)", []string{logID})
		return err
	}); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil { // runs the 25-log check: 1 < 25
		t.Fatal(err)
	}
	statusOf := func(u string) (s string) {
		_ = ing.pool.QueryRow(ctx, "select status from player_claims where user_id = $1", u).Scan(&s)
		return s
	}
	if statusOf(userA) != "unverified" {
		t.Fatalf("verified with 1 of 25 logs: %s", statusOf(userA))
	}
	var logs, games int64
	var status string
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select status, logs, games from public.my_tenhou_link()").Scan(&status, &logs, &games)
	}); err != nil || status != "unverified" || logs != 1 || games < 1 {
		t.Fatalf("my_tenhou_link: status=%s logs=%d games=%d err=%v", status, logs, games, err)
	}
	// With a threshold of 1, A (the earlier claim, with the log) is verified; B is not.
	var n int
	_ = ing.pool.QueryRow(ctx, "select private.verify_claims_by_log_count(1)").Scan(&n)
	if n != 1 || statusOf(userA) != "verified" || statusOf(userB) != "unverified" {
		t.Fatalf("n=%d A=%s B=%s", n, statusOf(userA), statusOf(userB))
	}
	// B has no logs of Alice, so unlinking A doesn't verify B.
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.unlink_player('tenhou')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	_ = ing.pool.QueryRow(ctx, "select private.verify_claims_by_log_count(1)").Scan(&n)
	if statusOf(userA) != "" || n != 0 || statusOf(userB) != "unverified" {
		t.Fatalf("after unlink: A=%q n=%d B=%s", statusOf(userA), n, statusOf(userB))
	}
}

// Linking a name runs the log-count check: logs submitted before linking count at once.
func TestClaimAfterLogsVerifiesImmediately(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select * from public.submit_logs($1)", []string{logID})
		return err
	}); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	// The fixture has one log, so stub the check with a threshold of 1; the test is that claim_player calls it.
	if _, err := ing.pool.Exec(ctx, `create or replace function private.verify_claims_by_log_count(p_needed int default 1) returns int
		language plpgsql security definer set search_path = '' as $f$
		declare v_n int;
		begin
		  update public.player_claims c set status = 'verified', method = 'log_count', verified_at = now()
		  where c.status = 'unverified' and exists (select 1 from public.log_submissions s
		    join private.tenhou_logs l on l.log_id = s.external_game_id and l.status = 'stored'
		    join public.game_participants gp on gp.game_id = l.game_id and gp.player_id = c.player_id
		    where s.user_id = c.user_id);
		  get diagnostics v_n = row_count; return v_n;
		end $f$`); err != nil {
		t.Fatal(err)
	}
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	var status string
	_ = ing.pool.QueryRow(ctx, "select status from player_claims where user_id = $1", userA).Scan(&status)
	if status != "verified" {
		t.Fatalf("claim after logs: status = %s, want verified", status)
	}
}
