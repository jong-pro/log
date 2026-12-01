-- anyRiichi handles (D-062, Q-086): /@handle, shown top-right like X/YouTube. 3–15 chars [A-Za-z0-9_], unique
-- case-insensitively (display keeps the case typed), reserved words refused, changeable once per 30 days
-- (case-only changes any time). Set only through set_handle.

alter table public.profiles
  add column handle text check (handle ~ '^[A-Za-z0-9_]{3,15}$'),
  add column handle_changed_at timestamptz;
create unique index profiles_handle_lower_idx on public.profiles (lower(handle));

create function private.handle_reserved(p_handle text) returns boolean
language sql immutable set search_path = '' as $$
  select lower(p_handle) = any (array[
    'admin', 'administrator', 'anyriichi', 'api', 'auth', 'about', 'en', 'ja', 'help', 'home', 'login', 'logout',
    'me', 'mod', 'moderator', 'operator', 'privacy', 'root', 'search', 'settings', 'signin', 'signout', 'signup',
    'staff', 'submit', 'support', 'system', 'tenhou', 'majsoul', 'mahjongsoul', 'riichicity', 'terms', 'u', 'user',
    'users', 'welcome', 'extension', 'leaderboards', 'noname'
  ]);
$$;

-- 'ok' | 'invalid' | 'reserved' | 'taken' (your own current handle counts as ok).
create function public.handle_status(p_handle text) returns text
language sql security definer set search_path = '' stable as $$
  select case
    when p_handle !~ '^[A-Za-z0-9_]{3,15}$' then 'invalid'
    when private.handle_reserved(p_handle) then 'reserved'
    when exists (select 1 from public.profiles p where lower(p.handle) = lower(p_handle)
                 and p.user_id is distinct from auth.uid()) then 'taken'
    else 'ok'
  end;
$$;

create function public.set_handle(p_handle text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old  text;
  v_at   timestamptz;
  v_st   text := public.handle_status(p_handle);
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v_st <> 'ok' then raise exception 'handle %', v_st using errcode = 'P0001'; end if;
  select handle, handle_changed_at into v_old, v_at from public.profiles where user_id = v_user;
  if v_old is not null and lower(v_old) <> lower(p_handle) and v_at > now() - interval '30 days' then
    raise exception 'handle too soon' using errcode = 'P0001';
  end if;
  update public.profiles
  set handle = p_handle,
      handle_changed_at = case when v_old is null or lower(v_old) <> lower(p_handle) then now() else handle_changed_at end
  where user_id = v_user;
exception when unique_violation then
  raise exception 'handle taken' using errcode = 'P0001';
end;
$$;

-- Public user page (/@handle): identity and linked platform accounts. Verified links are public; the owner
-- also sees their unverified ones. Never exposes the user id or email.
create function public.profile_by_handle(p_handle text)
returns table (handle text, joined timestamptz, is_me boolean, platform text, player_name text, claim_status text)
language sql security definer set search_path = '' stable as $$
  select pr.handle, pr.created_at, pr.user_id = auth.uid(), c.platform, pl.display_name, c.status
  from public.profiles pr
  left join public.player_claims c on c.user_id = pr.user_id
    and (c.status = 'verified' or (pr.user_id = auth.uid() and c.status in ('unverified', 'pending')))
  left join public.players pl on pl.id = c.player_id
  where lower(pr.handle) = lower(p_handle);
$$;

-- The handle that verifiably owns a platform player (shown on the player page), or null.
create function public.handle_for_player(p_player bigint) returns text
language sql security definer set search_path = '' stable as $$
  select pr.handle from public.player_claims c join public.profiles pr on pr.user_id = c.user_id
  where c.player_id = p_player and c.status = 'verified' and pr.handle is not null
  limit 1;
$$;

revoke all on function private.handle_reserved(text) from public;
revoke all on function public.handle_status(text) from public;
revoke all on function public.set_handle(text) from public;
revoke all on function public.profile_by_handle(text) from public;
revoke all on function public.handle_for_player(bigint) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.handle_status(text) to authenticated;
    grant execute on function public.set_handle(text) to authenticated;
    grant execute on function public.profile_by_handle(text) to authenticated;
    grant execute on function public.handle_for_player(bigint) to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.profile_by_handle(text) to anon;
    grant execute on function public.handle_for_player(bigint) to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.profile_by_handle(text) to service_role;
    grant execute on function public.handle_for_player(bigint) to service_role;
  end if;
end;
$$;
