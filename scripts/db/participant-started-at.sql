-- One-off rollout of D-081, step 2: after migration 20261220130000_participant_started_at.sql is applied and before
-- 20261220140000_participant_started_at_index.sql. Run by hand, NOT as
-- a migration (CREATE INDEX CONCURRENTLY and committing procedures can't run inside a transaction):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/db/participant-started-at.sql
-- 1. Backfill game_participants.started_at from games, one game-id range per committed batch (the worker keeps
--    writing meanwhile: new rows already carry the time, and the games trigger covers changed games). Re-runnable.
-- 2. Build the (player_id, started_at) index without blocking reads or writes. If it fails part-way it leaves an
--    INVALID index: drop it and run this file again.
-- 3. Vacuum to reclaim the old row versions and refresh planner statistics.
\timing on
set statement_timeout = 0;
set lock_timeout = '5s';

call private.backfill_participant_started_at(20000);

select count(*) as rows_still_missing
from public.game_participants where started_at is null;

create index concurrently if not exists game_participants_player_started_idx
  on public.game_participants (player_id, started_at desc, game_id desc)
  where player_id is not null;

vacuum (analyze) public.game_participants;

select pg_size_pretty(pg_relation_size('public.game_participants_player_started_idx')) as index_size,
       pg_size_pretty(pg_table_size('public.game_participants')) as table_size;
