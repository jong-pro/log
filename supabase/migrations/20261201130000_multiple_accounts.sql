-- Several accounts per platform (D-066, amends D-009): Tenhou allows alts, and players may collect them under
-- one anyRiichi profile. A user may claim any number of players on a platform, once each; each claim is
-- verified on its own (ID, or 25 logs containing that player). The "main" account (header, home page) is the
-- first verified claim, else the earliest. A verified player still belongs to one user only.

alter table public.player_claims drop constraint player_claims_user_id_platform_key;
alter table public.player_claims add constraint player_claims_user_player_key unique (user_id, player_id);
create index if not exists player_claims_user_idx on public.player_claims (user_id, platform);

-- Claim one more player (by exact name). Re-claiming a player you already claim keeps that claim; one you
-- had revoked or rejected starts over as unverified.
create or replace function public.claim_player(p_platform text, p_name text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_player bigint;
  v_claim  bigint;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_platform <> 'tenhou' then raise exception 'unsupported platform'; end if;
  -- Tenhou's guest login: shared by everyone playing as a guest, never one person (no player row).
  if p_name = 'NoName' then raise exception 'guest account cannot be claimed' using errcode = 'P0001'; end if;
  select id into v_player from public.players where platform = p_platform and platform_key = p_name;
  if v_player is null then
    -- Exact name typed but not seen yet: create it so their games attach as they appear.
    insert into public.players (platform, platform_key, display_name, first_seen_at, last_seen_at)
    values (p_platform, p_name, p_name, now(), now())
    on conflict (platform, platform_key) do update set platform_key = excluded.platform_key
    returning id into v_player;
  end if;
  delete from public.player_claims
  where user_id = v_user and player_id = v_player and status in ('revoked', 'rejected');
  insert into public.player_claims (user_id, player_id, platform) values (v_user, v_player, p_platform)
  on conflict (user_id, player_id) do nothing
  returning id into v_claim;
  if v_claim is null then
    select id into v_claim from public.player_claims where user_id = v_user and player_id = v_player;
  end if;
  perform private.verify_claims_by_log_count();
  return v_claim;
end;
$$;

-- All of the signed-in user's Tenhou accounts for Settings, main account first.
drop function public.my_tenhou_link();
create function public.my_tenhou_links()
returns table (player_id bigint, name text, status text, method text, games bigint, logs bigint,
               rank4 integer, rank3 integer, rating numeric)
language sql security definer set search_path = '' stable as $$
  select c.player_id, p.display_name, c.status, c.method,
         (select count(*) from public.game_participants gp where gp.player_id = c.player_id),
         (select count(distinct s.external_game_id)
          from public.log_submissions s
          join private.tenhou_logs l on l.log_id = s.external_game_id and l.status = 'stored'
          join public.game_participants gp on gp.game_id = l.game_id and gp.player_id = c.player_id
          where s.user_id = c.user_id and s.platform = 'tenhou'),
         (select gp.est_rank_after from public.game_participants gp join public.games g on g.id = gp.game_id
          join public.rulesets r on r.id = g.ruleset_id
          where gp.player_id = c.player_id and r.players = 4 and gp.est_rank_after is not null
          order by g.started_at desc, g.id desc limit 1),
         (select gp.est_rank_after from public.game_participants gp join public.games g on g.id = gp.game_id
          join public.rulesets r on r.id = g.ruleset_id
          where gp.player_id = c.player_id and r.players = 3 and gp.est_rank_after is not null
          order by g.started_at desc, g.id desc limit 1),
         (select gp.rating_before from public.game_participants gp join public.games g on g.id = gp.game_id
          where gp.player_id = c.player_id and gp.rating_before is not null
          order by g.started_at desc, g.id desc limit 1)
  from public.player_claims c
  join public.players p on p.id = c.player_id
  where c.user_id = auth.uid() and c.platform = 'tenhou' and c.status <> 'revoked'
  order by (c.status = 'verified') desc, c.opened_at, c.id;
$$;

-- Unlink one account (any status). Stats stay public (D-030); only the link goes.
drop function public.unlink_player(text);
create function public.unlink_player(p_player bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from public.player_claims where user_id = auth.uid() and player_id = p_player;
end;
$$;

-- Extension identity: every linked Tenhou name (games by any of them are "mine"), main account first.
drop function public.ext_whoami(text);
create function public.ext_whoami(p_token text)
returns table (name text, names text[], submitted bigint, last_submitted timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := private.extension_user(p_token);
  v_names text[];
begin
  if v_user is null then raise exception 'invalid token' using errcode = '28000'; end if;
  select coalesce(array_agg(p.display_name order by (c.status = 'verified') desc, c.opened_at, c.id), '{}')
  into v_names
  from public.player_claims c join public.players p on p.id = c.player_id
  where c.user_id = v_user and c.platform = 'tenhou' and c.status in ('unverified', 'pending', 'verified');
  return query
    select v_names[1], v_names,
           (select count(*) from public.log_submissions s where s.user_id = v_user and s.source = 'extension'),
           (select max(s.created_at) from public.log_submissions s where s.user_id = v_user and s.source = 'extension');
end;
$$;

revoke all on function public.my_tenhou_links() from public;
revoke all on function public.unlink_player(bigint) from public;
revoke all on function public.ext_whoami(text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.my_tenhou_links() to authenticated;
    grant execute on function public.unlink_player(bigint) to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.ext_whoami(text) to anon;
  end if;
end;
$$;

-- Player page "Is this you?" banner (D-066): shown while no user has verified the player.
create function public.player_has_verified_owner(p_player bigint) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.player_claims where player_id = p_player and status = 'verified');
$$;
revoke all on function public.player_has_verified_owner(bigint) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.player_has_verified_owner(bigint) to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.player_has_verified_owner(bigint) to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.player_has_verified_owner(bigint) to service_role;
  end if;
end;
$$;
