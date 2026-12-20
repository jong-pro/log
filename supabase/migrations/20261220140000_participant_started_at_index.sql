-- D-081, step 3 of the rollout in 20261220130000_participant_started_at.sql. On production the index was built
-- CONCURRENTLY by scripts/db/participant-started-at.sql first, so this is a no-op there; fresh databases (tests,
-- local) get the index here. Apply it only after that script has finished.
create index if not exists game_participants_player_started_idx
  on public.game_participants (player_id, started_at desc, game_id desc)
  where player_id is not null;
