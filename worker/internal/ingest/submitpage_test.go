package ingest

import (
	"context"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/joshk0/anyriichi/worker/internal/dbtest"
)

// The Submit page RPCs (D-079): summary counts, recent problems, recent games without logs, coverage.
func TestSubmitPageRPCs(t *testing.T) {
	pool := dbtest.New(t)
	newUsers(t, pool)
	ctx := context.Background()
	if err := asUser(t, pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	seed := `
with r as (
  insert into rulesets (platform, code, players, length, lobby, ranked, aka, kuitan)
  values ('tenhou', '00a9', 4, 'south', 'tokujou', true, true, true) returning id
),
g as (
  insert into games (platform, ruleset_id, match_key, started_at, has_full_log)
  select 'tenhou', r.id, k, now() - d * interval '1 day', fl from r,
    (values ('g1', 2, false), ('g2', 1, true), ('g3', 20, false), ('g4', 3, false)) v(k, d, fl)
  returning id, match_key
),
alice as (select id from players where platform = 'tenhou' and platform_key = 'Alice')
insert into game_participants (game_id, placement, player_id, name, result_pt)
select g.id, p.placement, case when p.name = 'Alice' then (select id from alice) end, p.name, p.pt
from g join (values
  ('g1', 1, 'Bob', 55.0), ('g1', 2, 'Alice', 10.0), ('g1', 3, 'Carol', -20.0), ('g1', 4, 'Dave', -45.0),
  ('g2', 1, 'Alice', 60.0), ('g2', 2, 'Bob', 10.0), ('g2', 3, 'Carol', -25.0), ('g2', 4, 'Dave', -45.0),
  ('g3', 1, 'Alice', 60.0), ('g3', 2, 'Bob', 10.0), ('g3', 3, 'Carol', -25.0), ('g3', 4, 'Dave', -45.0),
  ('g4', 1, 'Erin', 60.0), ('g4', 2, 'Bob', 10.0), ('g4', 3, 'Carol', -25.0), ('g4', 4, 'Dave', -45.0)
) p(k, placement, name, pt) on p.k = g.match_key;

insert into private.tenhou_logs (log_id, game_id, status, reject_reason, source) values
  ('L1', (select id from games where match_key = 'g2'), 'stored', null, 'submission'),
  ('L2', null, 'failed', null, 'submission'),
  ('L3', null, 'rejected', 'not_ranked', 'submission'),
  ('L5', (select id from games where match_key = 'g4'), 'stored', null, 'submission');
insert into log_submissions (user_id, platform, external_game_id, created_at) values
  ($1, 'tenhou', 'L1', now()), ($1, 'tenhou', 'L2', now()),
  ($1, 'tenhou', 'L3', now() - interval '10 days'), ($1, 'tenhou', 'L4', now()), ($1, 'tenhou', 'L5', now());`
	// Several statements in one call can't take parameters, so the user id goes into the text (a test constant).
	if _, err := pool.Exec(ctx, strings.ReplaceAll(seed, "$1", "'"+userA+"'")); err != nil {
		t.Fatal(err)
	}

	type summary struct{ submitted, stored, queued, problems int }
	var sum summary
	var problems, games, coverage []string
	if err := asUser(t, pool, userA, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, "select * from public.my_submission_summary()").
			Scan(&sum.submitted, &sum.stored, &sum.queued, &sum.problems); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "select log_id || ':' || status from public.my_submission_problems() order by log_id")
		if err != nil {
			return err
		}
		if problems, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
			return err
		}
		rows, err = tx.Query(ctx, `select name || ':' || placement || ':' || result_pt || ':' || array_to_string(others, ',')
			from public.my_games_without_logs()`)
		if err != nil {
			return err
		}
		if games, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
			return err
		}
		rows, err = tx.Query(ctx, "select players || ':' || full_games || '/' || games from public.my_log_coverage()")
		if err != nil {
			return err
		}
		coverage, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	}); err != nil {
		t.Fatal(err)
	}
	// L1 stored; L4 has no log row yet (fetching); L2 failed, L3 rejected (10 days ago), L5's game lacks Alice.
	if sum != (summary{5, 1, 1, 3}) {
		t.Errorf("summary = %+v", sum)
	}
	// The 10-day-old rejection is past the 7-day window.
	if strings.Join(problems, " ") != "L2:failed L5:not_in_game" {
		t.Errorf("problems = %v", problems)
	}
	// g1 only: g2 has a log, g3 is 20 days old, g4 doesn't include Alice.
	if strings.Join(games, " ") != "Alice:2:10.0:Bob,Carol,Dave" {
		t.Errorf("games without logs = %v", games)
	}
	if strings.Join(coverage, " ") != "4:1/3" {
		t.Errorf("coverage = %v", coverage)
	}

	// Another user sees none of it.
	var theirs int
	if err := asUser(t, pool, userB, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `select (select submitted from public.my_submission_summary())
			+ (select count(*) from public.my_submission_problems())
			+ (select count(*) from public.my_games_without_logs())
			+ (select count(*) from public.my_log_coverage())`).Scan(&theirs)
	}); err != nil {
		t.Fatal(err)
	}
	if theirs != 0 {
		t.Errorf("user B sees %d rows", theirs)
	}
}
