package ingest

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/joshk0/anyriichi/worker/internal/queue"
)

// game_participants.started_at mirrors games.started_at (D-081): written on ingest, kept in step by the games
// trigger, and filled for older rows by the backfill procedure.
func TestParticipantStartedAt(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil { // summaries (start minute)
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil { // a full log merges into its game
		t.Fatal(err)
	}
	mismatched := func(step string) {
		t.Helper()
		var rows, off int
		if err := ing.pool.QueryRow(ctx, `select count(*), count(*) filter (where gp.started_at is distinct from g.started_at)
			from game_participants gp join games g on g.id = gp.game_id`).Scan(&rows, &off); err != nil {
			t.Fatal(err)
		}
		if rows == 0 || off != 0 {
			t.Errorf("%s: %d of %d participant rows don't match their game's start time", step, off, rows)
		}
	}
	mismatched("after ingest")

	// A changed start time reaches the participants through the trigger.
	if _, err := ing.pool.Exec(ctx, "update games set started_at = started_at + interval '7 minutes' where id = (select min(id) from games)"); err != nil {
		t.Fatal(err)
	}
	mismatched("after games update")

	// Rows from before the column existed are filled by the backfill, which commits per batch: called on its own,
	// outside a transaction, with the simple protocol as psql does.
	if _, err := ing.pool.Exec(ctx, "update game_participants set started_at = null"); err != nil {
		t.Fatal(err)
	}
	if _, err := ing.pool.Exec(ctx, "call private.backfill_participant_started_at(1)", pgx.QueryExecModeSimpleProtocol); err != nil {
		t.Fatal(err)
	}
	mismatched("after backfill")
}
