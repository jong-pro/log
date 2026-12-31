-- Mahjong Soul records for Kai (D-084; design: docs/design/majsoul-fetch.md in jong-pro/kai). One spare account's
-- token fetches one game at a time, for whoever holds the key (a cookie on log.jong.pro).
-- Reached only through the RPCs below with the anon key (no service role). Each checks the key itself, so calling
-- them directly gives nothing without it. Until a key hash is set, every call is refused:
--   update public.majsoul_fetch set key_sha256 = '<sha256 of the key, hex>';
create table if not exists public.majsoul_fetch (
  id boolean primary key default true check (id), -- a single row
  key_sha256 text check (key_sha256 ~ '^[0-9a-f]{64}$'),
  token jsonb,
  token_ok boolean not null default false, -- false once Mahjong Soul refuses the login, until a new token is saved
  last_fetch timestamptz
);
insert into public.majsoul_fetch (id) values (true) on conflict do nothing;

create table if not exists public.majsoul_records (
  game_id text primary key check (game_id ~ '^[0-9]{6}-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
  record text not null check (octet_length(record) <= 4194304), -- the raw ResGameRecord, base64
  fetched_at timestamptz not null default now()
);
alter table public.majsoul_fetch enable row level security;
alter table public.majsoul_records enable row level security;
revoke all on public.majsoul_fetch, public.majsoul_records from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.majsoul_fetch, public.majsoul_records from anon, authenticated;
  end if;
end;
$$;

create or replace function public.majsoul_check_key(p_key text)
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_key is null or not exists (
    select 1 from public.majsoul_fetch f where f.key_sha256 = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  ) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
end;
$$;

-- What to do for a game: {record} when saved; {no_token} when a new token is needed; {wait: seconds} when another
-- game was fetched under a minute ago; else {token}, having claimed the minute. The claim is one UPDATE on one row,
-- so two requests can't both get it. A fetch that then fails still used its minute.
create or replace function public.majsoul_claim(p_key text, p_game text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_record text;
  v_token jsonb;
  v_state record;
begin
  perform public.majsoul_check_key(p_key);
  select r.record into v_record from public.majsoul_records r where r.game_id = p_game;
  if v_record is not null then
    return jsonb_build_object('record', v_record);
  end if;
  update public.majsoul_fetch f set last_fetch = clock_timestamp()
   where f.token_ok and f.token is not null
     and (f.last_fetch is null or f.last_fetch <= clock_timestamp() - interval '60 seconds')
  returning f.token into v_token;
  if v_token is not null then
    return jsonb_build_object('token', v_token);
  end if;
  select f.token_ok and f.token is not null as ok, f.last_fetch into v_state from public.majsoul_fetch f;
  if not v_state.ok then
    return jsonb_build_object('no_token', true);
  end if;
  return jsonb_build_object('wait',
    greatest(1, ceil(extract(epoch from v_state.last_fetch + interval '60 seconds' - clock_timestamp())))::int);
end;
$$;

create or replace function public.majsoul_save(p_key text, p_game text, p_record text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.majsoul_check_key(p_key);
  insert into public.majsoul_records (game_id, record) values (p_game, p_record) on conflict (game_id) do nothing;
end;
$$;

create or replace function public.majsoul_set_token(p_key text, p_token jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.majsoul_check_key(p_key);
  if p_token is null or jsonb_typeof(p_token) <> 'object' or octet_length(p_token::text) > 4096 then
    raise exception 'invalid token' using errcode = '22023';
  end if;
  update public.majsoul_fetch set token = p_token, token_ok = true where id;
end;
$$;

-- Mahjong Soul refused this token: stop using it. Does nothing if a newer one was saved meanwhile.
create or replace function public.majsoul_token_refused(p_key text, p_token jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.majsoul_check_key(p_key);
  update public.majsoul_fetch set token_ok = false where id and token = p_token;
end;
$$;

revoke all on function public.majsoul_check_key(text), public.majsoul_claim(text, text), public.majsoul_save(text, text, text),
  public.majsoul_set_token(text, jsonb), public.majsoul_token_refused(text, jsonb) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    -- Supabase grants new functions to anon by default; the helper stays internal.
    revoke all on function public.majsoul_check_key(text) from anon, authenticated;
    grant execute on function public.majsoul_claim(text, text), public.majsoul_save(text, text, text),
      public.majsoul_set_token(text, jsonb), public.majsoul_token_refused(text, jsonb) to anon;
  end if;
end;
$$;
