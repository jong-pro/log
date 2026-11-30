-- Accounts (#12, #22, #27, #29, #31): profiles, platform claims, log submissions.
-- docs/design/storage/user-model.md, web/authentication.md, web/log-submission-and-privacy.md.
-- Owner-only rows via RLS; the worker (table owner) writes verification results and fetch status.

create table public.profiles (
  user_id        uuid primary key references auth.users on delete cascade,
  locale         text check (locale in ('en', 'ja')),
  log_visibility text not null default 'public' check (log_visibility in ('public', 'private')),  -- D-051
  onboarded_at   timestamptz,          -- first-login flow finished or skipped
  created_at     timestamptz not null default now()
);

-- Every new auth user gets a profile.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create table public.player_claims (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles on delete cascade,
  player_id    bigint not null references public.players,
  platform     text not null,
  status       text not null default 'unverified'
               check (status in ('unverified', 'pending', 'verified', 'rejected', 'revoked')),
  method       text check (method in ('log_count', 'id_secret', 'manual', 'extension', 'signature')),
  opened_at    timestamptz not null default now(),
  verified_at  timestamptz,
  unique (user_id, platform)                                   -- one account per platform (D-009)
);
create unique index player_claims_verified_idx on public.player_claims (player_id) where status = 'verified';
create index player_claims_player_idx on public.player_claims (player_id);

create table public.log_submissions (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles on delete cascade,
  platform         text not null check (platform in ('tenhou', 'majsoul')),
  external_game_id text not null,
  source           text not null default 'paste' check (source in ('paste', 'extension', 'premium_import', 'onboarding')),
  created_at       timestamptz not null default now(),
  unique (user_id, platform, external_game_id)
);

-- Tenhou ID verification requests (D-053). The ID is a login credential: it lives here only until
-- the worker has used it once, then the row's secret is erased whatever the outcome.
create table private.tenhou_id_verifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles on delete cascade,
  tenhou_id   text,                 -- erased (null) after the attempt
  status      text not null default 'queued' check (status in ('queued', 'verified', 'failed')),
  error       text,                 -- e.g. already_logged_in | invalid_id | not_ranked_player
  player_name text,
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.profiles enable row level security;
alter table public.player_claims enable row level security;
alter table public.log_submissions enable row level security;

create policy "own profile" on public.profiles for select using ((select auth.uid()) = user_id);
create policy "own profile update" on public.profiles for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "own claims" on public.player_claims for select using ((select auth.uid()) = user_id);
create policy "own submissions" on public.log_submissions for select using ((select auth.uid()) = user_id);

-- Users may change only these profile columns.
revoke update on public.profiles from authenticated, anon;
grant update (locale, log_visibility, onboarded_at) on public.profiles to authenticated;

-- ------------------------------------------------------------------ RPCs (called as the signed-in user)

-- Link a platform player by name (unverified claim). Replaces an earlier unverified claim on the
-- same platform; a verified claim must be unlinked in Settings first.
create function public.claim_player(p_platform text, p_name text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_player bigint;
  v_claim  bigint;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_platform <> 'tenhou' then raise exception 'unsupported platform'; end if;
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
  return v_claim;
end;
$$;

-- Queue a Tenhou ID verification (D-053). Returns the request id; poll tenhou_id_verification_status.
create function public.request_tenhou_id_verification(p_tenhou_id text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id   bigint;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_tenhou_id !~ '^ID[0-9A-Za-z]{8}-[0-9A-Za-z]{8}$' then raise exception 'invalid tenhou id' using errcode = '22023'; end if;
  if (select count(*) from private.tenhou_id_verifications
      where user_id = v_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too many attempts' using errcode = 'P0001';
  end if;
  insert into private.tenhou_id_verifications (user_id, tenhou_id) values (v_user, p_tenhou_id) returning id into v_id;
  perform queue.enqueue('tenhou.verify_id', jsonb_build_object('request_id', v_id), now(), 10::smallint, null, 1);
  return v_id;
end;
$$;

create function public.tenhou_id_verification_status(p_request bigint)
returns table (status text, error text, player_name text)
language sql security definer set search_path = '' stable as $$
  select v.status, v.error, v.player_name from private.tenhou_id_verifications v
  where v.id = p_request and v.user_id = auth.uid();
$$;

-- Submit log ids (already validated by the web app's detector; the worker re-validates).
-- Returns per-id status: queued | duplicate (already known; still associated) | invalid.
create function public.submit_logs(p_ids text[], p_source text default 'paste')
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
end;
$$;

-- Status of the signed-in user's submissions (joins private fetch status; only their own rows).
create function public.my_log_submissions(p_limit int default 50)
returns table (log_id text, submitted_at timestamptz, status text, reject_reason text, game_id bigint)
language sql security definer set search_path = '' stable as $$
  select s.external_game_id, s.created_at, coalesce(l.status, 'queued'), l.reject_reason, l.game_id
  from public.log_submissions s
  left join private.tenhou_logs l on l.log_id = s.external_game_id
  where s.user_id = auth.uid() and s.platform = 'tenhou'
  order by s.created_at desc
  limit least(p_limit, 200);
$$;

revoke all on function public.claim_player(text, text) from public, anon;
revoke all on function public.request_tenhou_id_verification(text) from public, anon;
revoke all on function public.tenhou_id_verification_status(bigint) from public, anon;
revoke all on function public.submit_logs(text[], text) from public, anon;
revoke all on function public.my_log_submissions(int) from public, anon;
grant execute on function public.claim_player(text, text) to authenticated;
grant execute on function public.request_tenhou_id_verification(text) to authenticated;
grant execute on function public.tenhou_id_verification_status(bigint) to authenticated;
grant execute on function public.submit_logs(text[], text) to authenticated;
grant execute on function public.my_log_submissions(int) to authenticated;

revoke all on private.tenhou_id_verifications from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on private.tenhou_id_verifications from %I', r);
      execute format('revoke insert, update, delete on public.player_claims, public.log_submissions from %I', r);
    end if;
  end loop;
end;
$$;
