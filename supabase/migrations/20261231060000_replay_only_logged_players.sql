-- Rank replay only for players with a full log (D-086). The replay knows nothing before a log shows the player's
-- rank, so for everyone else it read their whole history to write nothing: on 2026-12-31, 97% of the backlog, and the
-- largest share of the database's disk reads.
--
-- A player has a log when they have per-hand rows, or when one of the games being queued shows their rank (a first
-- log queues its players before its per-hand rows are written). That first log then replays their whole history.
create or replace function private.queue_rank_replay(p_game_ids bigint[], p_deferred boolean) returns void
language sql set search_path = '' as $$
  with ps as (
    select gp.player_id from public.game_participants gp
    where gp.game_id = any(p_game_ids) and gp.player_id is not null
    group by gp.player_id
    having bool_or(gp.rank_before is not null)
        or exists (select 1 from private.hand_player_stats h where h.player_id = gp.player_id)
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

-- Drop the queued players without a log. Skips rows a running replay batch holds, so this never waits for one.
delete from private.rank_replay_queue where player_id in (
  select q.player_id from private.rank_replay_queue q
  where not exists (select 1 from private.hand_player_stats h where h.player_id = q.player_id)
  for update of q skip locked);
