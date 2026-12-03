-- Suggestions without the latest rank: finding it walked every row of a player with no replayed rank yet (most
-- players), ~4 s cold for six suggestions. Game count (index-only) and last seen are enough to tell names apart.
drop function public.suggest_tenhou_players(text, integer);
create function public.suggest_tenhou_players(p_q text, p_limit integer default 6)
returns table (id bigint, name text, last_seen_at timestamptz, games bigint)
language sql stable security definer set search_path = '' as $$
  with m as (
    select p.id, p.display_name, p.last_seen_at
    from public.players p
    where p.platform = 'tenhou' and p.platform_key <> 'NoName' and length(p_q) between 1 and 32
      and (lower(p.platform_key) collate "C") >= (lower(p_q) collate "C")
      and (lower(p.platform_key) collate "C") < ((lower(p_q) || chr(1114111)) collate "C")
    order by p.last_seen_at desc
    limit least(greatest(p_limit, 1), 20)
  )
  select m.id, m.display_name, m.last_seen_at,
         (select count(*) from public.game_participants gp where gp.player_id = m.id)
  from m
  order by m.last_seen_at desc;
$$;
revoke all on function public.suggest_tenhou_players(text, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.suggest_tenhou_players(text, integer) to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.suggest_tenhou_players(text, integer) to authenticated;
  end if;
end;
$$;
