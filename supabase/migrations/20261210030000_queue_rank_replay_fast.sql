-- Hourly ingest had failed since 2026-12-08 03:39 UTC: queue_rank_replay hit the worker's 2-minute statement
-- timeout on every file. The planner computed "latest game shared with a claimed player" from the other side:
-- for each of the file's ~300 players it walked every game they ever played (thousands for regulars) and only
-- then looked for claimed players. Claimed players have ~1,300 games in total, so start there and materialise
-- the result (~3k rows, ~20 ms) before joining it to the file's players: >150 s → ~3 s per hourly file.
create or replace function private.queue_rank_replay(p_game_ids bigint[], p_deferred boolean) returns void
language sql set search_path = '' as $$
  with ps as (
    select distinct gp.player_id from public.game_participants gp
    where gp.game_id = any(p_game_ids) and gp.player_id is not null
  ), claimed as (
    select distinct c.player_id from public.player_claims c where c.status not in ('revoked', 'rejected')
  ), co as materialized (
    -- Every player who shared a game with a claimed player, and when last. Independent of ps on purpose.
    select gp.player_id, max(g.started_at) as at
    from claimed cl
    join public.game_participants mine on mine.player_id = cl.player_id
    join public.game_participants gp on gp.game_id = mine.game_id and gp.player_id <> cl.player_id
    join public.games g on g.id = mine.game_id
    group by gp.player_id
  )
  insert into private.rank_replay_queue as q (player_id, queued_at, deferred, watched, last_game, co_claimed)
  select ps.player_id, now(), p_deferred,
         exists (select 1 from claimed where claimed.player_id = ps.player_id)
           or exists (select 1 from public.player_follows f where f.player_id = ps.player_id)
           or exists (select 1 from private.player_page_views v where v.player_id = ps.player_id
                      and v.day >= (now() at time zone 'Asia/Tokyo')::date - 30),
         p.last_seen_at, co.at
  from ps join public.players p on p.id = ps.player_id
  left join co on co.player_id = ps.player_id
  order by ps.player_id -- stable lock order across concurrent writers
  on conflict (player_id) do update set
    queued_at  = excluded.queued_at,
    deferred   = q.deferred and excluded.deferred,
    watched    = excluded.watched,
    last_game  = excluded.last_game,
    co_claimed = excluded.co_claimed;
$$;
revoke all on function private.queue_rank_replay(bigint[], boolean) from public;

-- The planner thought there was one claim (stale stats on a tiny table).
analyze public.player_claims;
