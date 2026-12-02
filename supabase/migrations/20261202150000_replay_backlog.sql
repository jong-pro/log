-- Rank replay as a prioritised backlog (D-070). Archive ingest no longer triggers a replay per file: it parks
-- the players it touches as "deferred" and releases them once a complete archive run ends, so each player's
-- history is replayed once instead of after every daily file. The worker replays a capped amount per run,
-- most important first:
--   1. players someone on anyRiichi looks at: claimed (any open claim) or followed;
--   2. day of their last ranked game, newest first;
--   3. within a day, the most recent game shared with a claimed player;
--   then exact recency.

alter table private.rank_replay_queue
  add column deferred   boolean not null default false,  -- parked by archive ingest until its run completes
  add column watched    boolean not null default false,  -- claimed or followed
  add column last_game  timestamptz,                     -- players.last_seen_at when queued
  add column co_claimed timestamptz;                     -- latest game with a claimed player, if any

create index rank_replay_queue_order_idx on private.rank_replay_queue
  (watched desc, ((last_game at time zone 'Asia/Tokyo')::date) desc nulls last, co_claimed desc nulls last,
   last_game desc nulls last)
  where not deferred;
drop index if exists private.rank_replay_queue_queued_idx;

-- Queue the players of these games (p_deferred: archive ingest). A live (non-deferred) queueing always wins
-- over a deferred one; a deferred queueing never un-defers a live entry.
create or replace function private.queue_rank_replay(p_game_ids bigint[], p_deferred boolean) returns void
language sql set search_path = '' as $$
  with ps as (
    select distinct gp.player_id from public.game_participants gp
    where gp.game_id = any(p_game_ids) and gp.player_id is not null
  ), claimed as (
    select distinct c.player_id from public.player_claims c where c.status not in ('revoked', 'rejected')
  ), co as (
    -- Latest game each queued player shared with a claimed player (claimed players are few).
    select gp.player_id, max(g.started_at) as at
    from claimed cl
    join public.game_participants mine on mine.player_id = cl.player_id
    join public.game_participants gp on gp.game_id = mine.game_id and gp.player_id <> cl.player_id
    join public.games g on g.id = gp.game_id
    where gp.player_id in (select player_id from ps)
    group by gp.player_id
  )
  insert into private.rank_replay_queue as q (player_id, queued_at, deferred, watched, last_game, co_claimed)
  select ps.player_id, now(), p_deferred,
         exists (select 1 from claimed where claimed.player_id = ps.player_id)
           or exists (select 1 from public.player_follows f where f.player_id = ps.player_id),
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

-- After a complete archive run: everything it parked becomes claimable.
create or replace function private.release_deferred_replays() returns bigint
language sql set search_path = '' as $$
  with u as (update private.rank_replay_queue set deferred = false where deferred returning 1)
  select count(*) from u;
$$;

-- Claiming or following moves a queued player to the front.
create or replace function private.rank_replay_watch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.rank_replay_queue set watched = true where player_id = new.player_id and not watched;
  return null;
end;
$$;
create trigger rank_replay_watch_claim after insert or update of status on public.player_claims
  for each row when (new.status not in ('revoked', 'rejected')) execute function private.rank_replay_watch();
create trigger rank_replay_watch_follow after insert on public.player_follows
  for each row execute function private.rank_replay_watch();

-- Existing entries: fill the ordering keys.
update private.rank_replay_queue q set
  last_game = p.last_seen_at,
  watched = exists (select 1 from public.player_claims c where c.player_id = q.player_id and c.status not in ('revoked', 'rejected'))
         or exists (select 1 from public.player_follows f where f.player_id = q.player_id)
from public.players p where p.id = q.player_id;

revoke all on function private.queue_rank_replay(bigint[], boolean) from public;
revoke all on function private.release_deferred_replays() from public;
revoke all on function private.rank_replay_watch() from public;
