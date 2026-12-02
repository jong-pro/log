-- Player page views (D-071): one counter per player per JST day, counted server-side. No cookies, nothing about
-- the visitor (no IP, user agent or account) is stored. Read by the operator for "which pages are used", and by
-- the rank replay backlog: a player whose page was viewed in the last 30 days counts as watched (D-070).

create table private.player_page_views (
  player_id bigint not null references public.players (id) on delete cascade,
  day       date   not null,
  views     integer not null default 0,
  primary key (player_id, day)
);
create index player_page_views_day_idx on private.player_page_views (day);
revoke all on private.player_page_views from public;

-- Called by the player page after it is sent (not for obvious bots). Also moves a queued player to the front.
create or replace function public.record_player_view(p_player bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.player_page_views (player_id, day, views)
  select id, (now() at time zone 'Asia/Tokyo')::date, 1 from public.players where id = p_player
  on conflict (player_id, day) do update set views = private.player_page_views.views + 1;
  update private.rank_replay_queue set watched = true where player_id = p_player and not watched;
end;
$$;
revoke all on function public.record_player_view(bigint) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.record_player_view(bigint) to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.record_player_view(bigint) to authenticated;
  end if;
end;
$$;

-- Watched now also means "page viewed in the last 30 days".
create or replace function private.queue_rank_replay(p_game_ids bigint[], p_deferred boolean) returns void
language sql set search_path = '' as $$
  with ps as (
    select distinct gp.player_id from public.game_participants gp
    where gp.game_id = any(p_game_ids) and gp.player_id is not null
  ), claimed as (
    select distinct c.player_id from public.player_claims c where c.status not in ('revoked', 'rejected')
  ), co as (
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
           or exists (select 1 from public.player_follows f where f.player_id = ps.player_id)
           or exists (select 1 from private.player_page_views v where v.player_id = ps.player_id
                      and v.day >= (now() at time zone 'Asia/Tokyo')::date - 30),
         p.last_seen_at, co.at
  from ps join public.players p on p.id = ps.player_id
  left join co on co.player_id = ps.player_id
  order by ps.player_id
  on conflict (player_id) do update set
    queued_at  = excluded.queued_at,
    deferred   = q.deferred and excluded.deferred,
    watched    = excluded.watched,
    last_game  = excluded.last_game,
    co_claimed = excluded.co_claimed;
$$;
