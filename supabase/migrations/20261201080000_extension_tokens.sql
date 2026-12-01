-- Browser extension (docs/design/extension/browser-extension.md, Q-050): scoped tokens that can only submit
-- Tenhou logs and read the linked name. Only a SHA-256 hash of each token is stored.

create table private.extension_tokens (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles on delete cascade,
  token_hash   bytea not null unique,
  label        text,                      -- e.g. "Chrome"
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index extension_tokens_user_idx on private.extension_tokens (user_id);
revoke all on private.extension_tokens from public;

-- One implementation of the submission rules (D-012, D-060) for the site and the extension.
create function private.submit_logs_for(p_user uuid, p_ids text[], p_source text)
returns table (log_id text, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_id  text;
  v_new boolean;
begin
  if not exists (select 1 from public.player_claims where user_id = p_user and platform = 'tenhou'
                 and status in ('unverified', 'pending', 'verified')) then
    raise exception 'link a tenhou name first' using errcode = 'P0001';
  end if;
  if array_length(p_ids, 1) > 200 then raise exception 'too many logs at once' using errcode = 'P0001'; end if;
  foreach v_id in array p_ids loop
    if v_id !~ '^\d{10}gm-[0-9a-f]{4}-\d{4,5}-x?[0-9a-f]{8,16}$' then
      log_id := v_id; status := 'invalid'; return next; continue;
    end if;
    insert into public.log_submissions (user_id, platform, external_game_id, source)
    values (p_user, 'tenhou', v_id, p_source) on conflict do nothing;
    insert into private.tenhou_logs (log_id, source) values (v_id, 'submission')
    on conflict (log_id) do nothing returning true into v_new;
    if v_new then
      perform queue.enqueue('tenhou.log', jsonb_build_object('log_id', v_id), now(), 5::smallint, v_id, 5);
      log_id := v_id; status := 'queued';
    else
      log_id := v_id; status := 'duplicate';   -- already known: association only, never refetched
    end if;
    v_new := null;
    return next;
  end loop;
  perform private.verify_claims_by_log_count();
end;
$$;
revoke all on function private.submit_logs_for(uuid, text[], text) from public;

create or replace function public.submit_logs(p_ids text[], p_source text default 'paste')
returns table (log_id text, status text)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_source not in ('paste', 'onboarding') then raise exception 'invalid source' using errcode = '22023'; end if;
  return query select * from private.submit_logs_for(auth.uid(), p_ids, p_source);
end;
$$;

-- The user behind a live token (null if unknown or revoked); marks it used.
create function private.extension_user(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  update private.extension_tokens set last_used_at = now()
  where token_hash = sha256(convert_to(p_token, 'UTF8')) and revoked_at is null
  returning user_id into v_user;
  return v_user;
end;
$$;
revoke all on function private.extension_user(text) from public;

-- Signed-in user, on the connect page: issue a token (returned once, never stored in clear).
create function public.create_extension_token(p_label text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := 'ar_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (select 1 from public.player_claims where user_id = auth.uid() and platform = 'tenhou'
                 and status in ('unverified', 'pending', 'verified')) then
    raise exception 'link a tenhou name first' using errcode = 'P0001';
  end if;
  insert into private.extension_tokens (user_id, token_hash, label)
  values (auth.uid(), sha256(convert_to(v_token, 'UTF8')), left(p_label, 40));
  return v_token;
end;
$$;

create function public.my_extension_tokens()
returns table (id bigint, label text, created_at timestamptz, last_used_at timestamptz)
language sql security definer set search_path = '' stable as $$
  select t.id, t.label, t.created_at, t.last_used_at from private.extension_tokens t
  where t.user_id = auth.uid() and t.revoked_at is null order by t.created_at desc;
$$;

create function public.revoke_extension_token(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update private.extension_tokens set revoked_at = now()
  where id = p_id and user_id = auth.uid() and revoked_at is null;
$$;

-- Called by the extension (via the web app's /api/ext routes) with its token.
create function public.ext_whoami(p_token text)
returns table (name text, submitted bigint, last_submitted timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := private.extension_user(p_token);
begin
  if v_user is null then raise exception 'invalid token' using errcode = '28000'; end if;
  return query
    select (select p.display_name from public.player_claims c join public.players p on p.id = c.player_id
            where c.user_id = v_user and c.platform = 'tenhou' and c.status in ('unverified', 'pending', 'verified')),
           (select count(*) from public.log_submissions s where s.user_id = v_user and s.source = 'extension'),
           (select max(s.created_at) from public.log_submissions s where s.user_id = v_user and s.source = 'extension');
end;
$$;

create function public.ext_submit_logs(p_token text, p_ids text[])
returns table (log_id text, status text)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := private.extension_user(p_token);
begin
  if v_user is null then raise exception 'invalid token' using errcode = '28000'; end if;
  return query select * from private.submit_logs_for(v_user, p_ids, 'extension');
end;
$$;

create function public.ext_revoke(p_token text) returns void
language sql security definer set search_path = '' as $$
  update private.extension_tokens set revoked_at = now()
  where token_hash = sha256(convert_to(p_token, 'UTF8')) and revoked_at is null;
$$;

revoke all on function public.create_extension_token(text) from public;
revoke all on function public.my_extension_tokens() from public;
revoke all on function public.revoke_extension_token(bigint) from public;
revoke all on function public.ext_whoami(text) from public;
revoke all on function public.ext_submit_logs(text, text[]) from public;
revoke all on function public.ext_revoke(text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.create_extension_token(text) to authenticated;
    grant execute on function public.my_extension_tokens() to authenticated;
    grant execute on function public.revoke_extension_token(bigint) to authenticated;
    grant execute on function public.ext_revoke(text) to authenticated;   -- connect page discards a token it couldn't hand over
  end if;
  -- The extension has no Supabase session: token functions are callable with the anon key.
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.ext_whoami(text) to anon;
    grant execute on function public.ext_submit_logs(text, text[]) to anon;
    grant execute on function public.ext_revoke(text) to anon;
  end if;
end;
$$;
