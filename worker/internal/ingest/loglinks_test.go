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
