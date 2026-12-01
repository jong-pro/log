-- Linking a name runs the 25-log check at once (D-022): users who already submitted enough logs
-- containing that player are verified the moment they link, not at their next submission.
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
  if exists (select 1 from public.player_claims where user_id = v_user and platform = p_platform and status = 'verified') then
    raise exception 'already verified on this platform' using errcode = 'P0001';
  end if;
  delete from public.player_claims where user_id = v_user and platform = p_platform;
  insert into public.player_claims (user_id, player_id, platform) values (v_user, v_player, p_platform)
  returning id into v_claim;
  perform private.verify_claims_by_log_count();
  return v_claim;
end;
$$;
