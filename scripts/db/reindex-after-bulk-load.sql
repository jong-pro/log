-- One-off maintenance after a bulk load or backfill (D-063, part B). Run by hand, NOT as a migration
-- (REINDEX CONCURRENTLY and VACUUM can't run inside a transaction):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/db/reindex-after-bulk-load.sql
-- Rebuilds bloated indexes without blocking reads or writes (each needs free disk about its own size while it
-- builds), then vacuums and refreshes planner statistics. Safe to re-run.
\timing on
select indexrelid::regclass as index, pg_size_pretty(pg_relation_size(indexrelid)) as before
from pg_index where indrelid in ('public.game_participants'::regclass, 'public.games'::regclass, 'public.players'::regclass,
                                 'public.rulesets'::regclass, 'private.rank_replay_queue'::regclass)
order by pg_relation_size(indexrelid) desc;

reindex table concurrently public.game_participants;
reindex table concurrently public.games;
reindex table concurrently public.players;
reindex table concurrently public.rulesets;
reindex table concurrently private.rank_replay_queue;

vacuum (analyze) public.game_participants;
vacuum (analyze) public.games;
vacuum (analyze) public.players;
vacuum (analyze) public.rulesets;
vacuum (analyze) private.rank_replay_queue;

select indexrelid::regclass as index, pg_size_pretty(pg_relation_size(indexrelid)) as after
from pg_index where indrelid in ('public.game_participants'::regclass, 'public.games'::regclass, 'public.players'::regclass,
                                 'public.rulesets'::regclass, 'private.rank_replay_queue'::regclass)
order by pg_relation_size(indexrelid) desc;
