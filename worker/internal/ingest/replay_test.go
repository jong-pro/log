package ingest

import (
	"context"
	"encoding/json"
	"math/rand"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/joshk0/anyriichi/worker/internal/queue"
	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

func queuedNames(t *testing.T, ing *Tenhou) string {
	t.Helper()
	var s string
	if err := ing.pool.QueryRow(context.Background(), `select coalesce(string_agg(p.platform_key, ',' order by p.platform_key collate "C"), '')
		from private.rank_replay_queue q join players p on p.id = q.player_id`).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

// Only players with a full log are queued, starting with the log that first shows their rank (D-086).
func TestReplayQueuesOnlyPlayersWithLogs(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	hour := time.Date(2026, 11, 26, 3, 0, 0, 0, tenhou.JST)
	results := func() {
		t.Helper()
		if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
			t.Fatal(err)
		}
	}
	results()
	if q := queuedNames(t, ing); q != "" {
		t.Errorf("queued without a log: %s", q)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	want := "Alice,Carol,Dave,ボブ"
	if q := queuedNames(t, ing); q != want {
		t.Errorf("after a first log: queued %s, want %s", q, want)
	}
	if _, err := ing.ReplayRanks(ctx); err != nil {
		t.Fatal(err)
	}
	results() // later results: Eve and Frank still have no log
	if q := queuedNames(t, ing); q != want {
		t.Errorf("after later results: queued %s, want %s", q, want)
	}
	if _, err := ing.pool.Exec(ctx, "delete from private.rank_replay_queue"); err != nil {
		t.Fatal(err)
	}
	if n, err := ing.QueueReplayAll(ctx); err != nil || n != 4 || queuedNames(t, ing) != want {
		t.Errorf("replay all queued %d (%s), err %v", n, queuedNames(t, ing), err)
	}
}

// Replaying only players with a log, and writing only changed rows, ends in the same state as replaying everyone and
// writing every row.
func TestReplayMatchesFullReplay(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	hour := time.Date(2026, 11, 26, 3, 0, 0, 0, tenhou.JST)
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
		t.Fatal(err)
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := ing.pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%v\n%s", err, sql)
		}
	}
	const players, games = 40, 1500
	exec(`insert into players (platform, platform_key, display_name, first_seen_at, last_seen_at) select 'tenhou', 'P' || i, 'P' || i, now(), now() from generate_series(1, $1::int) i`, players)
	var ids []int64
	if err := ing.pool.QueryRow(ctx, `select array_agg(id order by id) from players where platform_key ~ '^P[0-9]+$'`).Scan(&ids); err != nil {
		t.Fatal(err)
	}
	exec(`insert into games (platform, ruleset_id, match_key, started_at)
		select 'tenhou', (select id from rulesets where players = 4 order by id offset i % (select count(*) from rulesets where players = 4) limit 1),
		       'synthetic' || i, timestamptz '2026-01-01' + i * interval '1 hour' from generate_series(1, $1::int) i`, games)
	rng := rand.New(rand.NewSource(1))
	var gi, pl, pid []int64
	var rank []*int32
	for g := 1; g <= games; g++ {
		for place, p := range rng.Perm(players)[:4] {
			gi, pl, pid = append(gi, int64(g)), append(pl, int64(place+1)), append(pid, ids[p])
			var r *int32
			if p < players/2 && rng.Intn(25) == 0 { // half the players have logs of some games
				v := int32(9 + rng.Intn(4))
				r = &v
			}
			rank = append(rank, r)
		}
	}
	// Some rows start with stale results or a known delta.
	exec(`insert into game_participants (game_id, placement, seat, player_id, name, result_pt, rank_before, rank_pt_delta, est_rank_after, est_pt_min, est_pt_max, rank_event)
		select g.id, u.pl, u.pl - 1, u.pid, 'x', 0, u.rank, case when u.g % 3 = 0 then 45 end,
		       case when logged and u.g % 7 = 0 then 3 end, case when logged and u.g % 7 = 0 then 1 end, case when logged and u.g % 7 = 0 then 2 end,
		       case when logged and u.g % 14 = 0 then 'promotion' end
		from (select *, bool_or(rank is not null) over (partition by pid) as logged
		      from unnest($1::bigint[], $2::bigint[], $3::bigint[], $4::int[]) as x(g, pl, pid, rank)) u
		join games g on g.match_key = 'synthetic' || u.g`, gi, pl, pid, rank)
	exec(`insert into private.hands (game_id, hand_index, round, honba, riichi_sticks, dealer_seat, outcome)
		select distinct game_id, 0, 0, 0, 0, 0, 'draw' from game_participants where rank_before is not null`)
	exec(`insert into private.hand_player_stats (game_id, hand_index, seat, player_id)
		select game_id, 0, seat, player_id from game_participants where rank_before is not null`)

	exec(`select private.queue_rank_replay((select array_agg(id) from games), false)`)
	n, err := ing.ReplayRanks(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if n == 0 || n > players/2 {
		t.Fatalf("replayed %d players, want at most the %d with logs", n, players/2)
	}
	state := func(col string) string {
		var s string
		if err := ing.pool.QueryRow(ctx, `select string_agg(`+col+`, ';' order by game_id, placement) from game_participants`).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	const values = `concat_ws(',', coalesce(est_rank_after::text,'-'), coalesce(est_pt_min::text,'-'), coalesce(est_pt_max::text,'-'), coalesce(rank_event,'-'), coalesce(rank_pt_delta::text,'-'))`
	got, versions := state(values), state(`xmin::text`)

	// The old way: everyone, every row.
	rows, err := ing.q.ListReplayGames(ctx, ids)
	if err != nil {
		t.Fatal(err)
	}
	for i := range rows {
		rows[i].EstRankAfter = pgtype.Int2{Int16: -1, Valid: true} // never equal, so every row is written
	}
	all := replayWrites(rows)
	if len(all.GameIds) != games*4 {
		t.Fatalf("full replay covers %d rows, want %d", len(all.GameIds), games*4)
	}
	if err := ing.q.WriteReplayResults(ctx, all); err != nil {
		t.Fatal(err)
	}
	if state(values) != got {
		t.Error("a full replay gives different results")
	}
	if state(`xmin::text`) != versions {
		t.Error("a full replay still had rows to change")
	}
	known := 0
	for _, v := range strings.Split(got, ";") {
		if !strings.HasPrefix(v, "-") {
			known++
		}
	}
	if known < 1000 || !strings.Contains(got, "promotion") || !strings.Contains(got, "demotion") {
		t.Errorf("weak test data: %d known ranks", known)
	}
	// Nothing changed since, so nothing is written.
	if rows, err = ing.q.ListReplayGames(ctx, ids); err != nil {
		t.Fatal(err)
	}
	if w := replayWrites(rows); len(w.GameIds) != 0 {
		t.Errorf("%d unchanged rows would be written", len(w.GameIds))
	}
}
