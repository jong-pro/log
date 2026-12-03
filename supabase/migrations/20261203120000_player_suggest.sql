-- Home page search suggestions (D-072) and the search page: case-insensitive name-prefix lookups used to scan the
-- whole players table (~650 ms). An index on lower(name) in C collation answers "starts with" as a range
-- (works with a parameter, unlike LIKE on a pattern index, which needs the prefix known when planning).
create index if not exists players_tenhou_prefix_idx on public.players ((lower(platform_key) collate "C")) include (last_seen_at)
  where platform = 'tenhou';

-- Players whose name starts with p_q (case-insensitive), most recently active first, with their game count and
-- latest replayed rank. Called by /api/suggest (edge-cached) and the search page.
create or replace function public.suggest_tenhou_players(p_q text, p_limit integer default 6)
returns table (id bigint, name text, last_seen_at timestamptz, games bigint, rank smallint, rank_players smallint)
language sql stable security definer set search_path = '' as $$
  with m as (
    select p.id, p.display_name, p.last_seen_at
    from public.players p
    where p.platform = 'tenhou' and p.platform_key <> 'NoName'
      and (lower(p.platform_key) collate "C") >= (lower(p_q) collate "C")
      and (lower(p.platform_key) collate "C") < ((lower(p_q) || chr(1114111)) collate "C")
    order by p.last_seen_at desc
    limit least(greatest(p_limit, 1), 20)
  )
  select m.id, m.display_name, m.last_seen_at,
         (select count(*) from public.game_participants gp where gp.player_id = m.id),
         r.est_rank_after, r.players
  from m
  left join lateral (
    -- Latest game with a replayed rank (by ingestion order: cheap, and good enough for a suggestion).
    select gp.est_rank_after, ru.players
    from public.game_participants gp
    join public.games g on g.id = gp.game_id
    join public.rulesets ru on ru.id = g.ruleset_id
    where gp.player_id = m.id and gp.est_rank_after is not null
    order by gp.game_id desc limit 1
  ) r on true
  where length(p_q) between 1 and 32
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
