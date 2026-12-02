-- Following (D-068): signed-in users follow individual players (platform accounts, not anyRiichi users) and get
-- a news feed of their games. Follows are private: only the follower can read them, nobody sees follower counts.

create table public.player_follows (
  user_id    uuid not null references auth.users (id) on delete cascade,
  player_id  bigint not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, player_id)
);
alter table public.player_follows enable row level security;
create policy "own follows" on public.player_follows for select using ((select auth.uid()) = user_id);
-- Writes go through follow_player / unfollow_player (cap and own-player checks).

-- Follow or unfollow one player. Not your own claimed players (they're on your page already), at most 200.
create or replace function public.follow_player(p_player bigint, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not p_on then
    delete from public.player_follows where user_id = v_user and player_id = p_player;
    return;
  end if;
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.player_claims where user_id = v_user and player_id = p_player
             and status not in ('revoked', 'rejected')) then
    raise exception 'own player' using errcode = 'P0001';
  end if;
  if (select count(*) from public.player_follows where user_id = v_user) >= 200 then
    raise exception 'follow limit reached' using errcode = 'P0001';
  end if;
  insert into public.player_follows (user_id, player_id) values (v_user, p_player) on conflict do nothing;
end;
$$;

-- The feed: newest games of the players the caller follows, one row per game, keyset-paginated by
-- (started_at, game_id). p_filter: 'all' | 'events' (a followed player was promoted/demoted in a confirmed
-- game) | 'big' (a followed player had a baiman or better). Returns the followed players in each game.
create or replace function public.following_feed(p_filter text default 'all', p_before timestamptz default null,
                                                 p_before_game bigint default null, p_limit integer default 50)
returns table (game_id bigint, started_at timestamptz, followed bigint[])
language sql security invoker set search_path = '' stable as $$
  select g.id, g.started_at, array_agg(gp.player_id order by gp.placement)
  from public.player_follows f
  join public.game_participants gp on gp.player_id = f.player_id
  join public.games g on g.id = gp.game_id
  where f.user_id = (select auth.uid())
    and (p_before is null or (g.started_at, g.id) < (p_before, coalesce(p_before_game, 9223372036854775807)))
    and case p_filter
          when 'events' then gp.rank_event is not null and g.sources && array['scb', 'scc']
          when 'big' then gp.big_hand is not null
          else true
        end
  group by g.id, g.started_at
  order by g.started_at desc, g.id desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- The caller's followed players for the feed's side list, with their latest replayed rank per mode.
create or replace function public.my_follows()
returns table (player_id bigint, platform text, name text, rank4 integer, rank3 integer)
language sql security invoker set search_path = '' stable as $$
  select f.player_id, p.platform, p.display_name,
         (select gp.est_rank_after from public.game_participants gp join public.games g on g.id = gp.game_id
          join public.rulesets r on r.id = g.ruleset_id
          where gp.player_id = f.player_id and r.players = 4 and gp.est_rank_after is not null
          order by g.started_at desc, g.id desc limit 1),
         (select gp.est_rank_after from public.game_participants gp join public.games g on g.id = gp.game_id
          join public.rulesets r on r.id = g.ruleset_id
          where gp.player_id = f.player_id and r.players = 3 and gp.est_rank_after is not null
          order by g.started_at desc, g.id desc limit 1)
  from public.player_follows f
  join public.players p on p.id = f.player_id
  where f.user_id = (select auth.uid())
  order by lower(p.display_name);
$$;

revoke all on function public.my_follows() from public;
revoke all on function public.follow_player(bigint, boolean) from public;
revoke all on function public.following_feed(text, timestamptz, bigint, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.follow_player(bigint, boolean) to authenticated;
    grant execute on function public.following_feed(text, timestamptz, bigint, integer) to authenticated;
    grant execute on function public.my_follows() to authenticated;
    grant select on public.player_follows to authenticated;
  end if;
end;
$$;
