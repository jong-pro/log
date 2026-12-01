-- Settings page (#32): linked-account summary, unlink, and 25-log verification (D-011, D-022).

-- Verify unverified Tenhou claims whose user has submitted p_needed stored (ranked) logs containing the
-- claimed player. Never overrides another user's verified claim; if several users qualify for one player,
-- the earliest claim wins. Called by the worker after storing a log and by submit_logs. Returns the count.
create function private.verify_claims_by_log_count(p_needed int default 25) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  with eligible as (
    select distinct on (c.player_id) c.id
    from public.player_claims c
    where c.platform = 'tenhou' and c.status in ('unverified', 'pending')
      and not exists (select 1 from public.player_claims v where v.player_id = c.player_id and v.status = 'verified')
      and (select count(distinct s.external_game_id)
           from public.log_submissions s
           join private.tenhou_logs l on l.log_id = s.external_game_id and l.status = 'stored'
           join public.game_participants gp on gp.game_id = l.game_id and gp.player_id = c.player_id
           where s.user_id = c.user_id and s.platform = 'tenhou') >= p_needed
    order by c.player_id, c.opened_at, c.id
  )
  update public.player_claims c set status = 'verified', method = 'log_count', verified_at = now()
  from eligible e where c.id = e.id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.verify_claims_by_log_count(int) from public;

-- Submitting logs that are already stored (e.g. Houou logs we fetched ourselves) counts at once.
create or replace function public.submit_logs(p_ids text[], p_source text default 'paste')
returns table (log_id text, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_id   text;
  v_new  boolean;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if array_length(p_ids, 1) > 200 then raise exception 'too many logs at once' using errcode = 'P0001'; end if;
  foreach v_id in array p_ids loop
    if v_id !~ '^\d{10}gm-[0-9a-f]{4}-\d{4,5}-x?[0-9a-f]{8,16}$' then
      log_id := v_id; status := 'invalid'; return next; continue;
    end if;
    insert into public.log_submissions (user_id, platform, external_game_id, source)
    values (v_user, 'tenhou', v_id, p_source) on conflict do nothing;
    insert into private.tenhou_logs (log_id, source) values (v_id, 'submission')
    on conflict (log_id) do nothing returning true into v_new;
    if v_new then
      perform queue.enqueue('tenhou.log', jsonb_build_object('log_id', v_id), now(), 5::smallint, v_id, 5);
      log_id := v_id; status := 'queued';
    else
      log_id := v_id; status := 'duplicate';
    end if;
    v_new := null;
    return next;
  end loop;
  perform private.verify_claims_by_log_count();
end;
$$;

-- The signed-in user's Tenhou link for Settings: claim, games, logs submitted toward verification,
-- latest dan (3p and 4p) and latest R from a full log.
create function public.my_tenhou_link()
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
  limit 1;
$$;

-- Unlink a platform account (any status). Stats stay public (D-030); only the link goes.
create function public.unlink_player(p_platform text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from public.player_claims where user_id = auth.uid() and platform = p_platform;
end;
$$;

revoke all on function public.my_tenhou_link() from public, anon;
revoke all on function public.unlink_player(text) from public, anon;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.my_tenhou_link() from anon;
    revoke all on function public.unlink_player(text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.my_tenhou_link() to authenticated;
    grant execute on function public.unlink_player(text) to authenticated;
  end if;
end;
$$;

-- Users who already qualify.
select private.verify_claims_by_log_count();
