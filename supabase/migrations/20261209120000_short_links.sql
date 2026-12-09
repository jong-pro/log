-- Short links for Kai reviews (D-074). l.jong.pro/<code> redirects to kai.jong.pro/#l=<code>; Kai then fetches the
-- stored hash ("s=<step>&r=<review>", the same text a long share link carries after '#') from
-- log.jong.pro/api/short/<code>. Opt-in from Kai's Share menu; the long link stays the default and uploads nothing.
-- Reached only through the two RPCs below with the anon key (no service role), like the extension API.
create table if not exists public.short_links (
  code text primary key check (code ~ '^[A-Za-z0-9]{7}$'),
  hash text not null,
  hash_md5 text generated always as (md5(hash)) stored,
  bytes integer generated always as (octet_length(hash)) stored,
  -- sha256 of the creator's IP and the UTC day (computed by the route): enough to rate-limit, not to track.
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create unique index if not exists short_links_hash_md5_idx on public.short_links (hash_md5);
create index if not exists short_links_ip_idx on public.short_links (ip_hash, created_at);
create index if not exists short_links_created_idx on public.short_links (created_at);
alter table public.short_links enable row level security;
revoke all on public.short_links from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.short_links from anon, authenticated;
  end if;
end;
$$;

-- Stores a hash and returns its code; the same hash always gets the same code. Limits: 512 KB per link, 30 new
-- links per IP an hour, 50 MB of new links a day in all (the RPC is callable directly with any ip hash, so the daily
-- cap is the real backstop). Codes: 7 characters from a 55-letter alphabet without look-alikes, from
-- gen_random_uuid's random bytes.
create or replace function public.short_link_create(p_hash text, p_ip_hash text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  v_code text;
  v_bytes bytea;
  v_existing text;
begin
  if p_hash is null or octet_length(p_hash) > 524288 or p_hash !~ '^(s=[A-Za-z0-9.-]{1,40}&)?r=[A-Za-z0-9_-]+$' then
    raise exception 'invalid review' using errcode = '22023';
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid ip hash' using errcode = '22023';
  end if;
  select s.code into v_existing from public.short_links s where s.hash_md5 = md5(p_hash) and s.hash = p_hash;
  if v_existing is not null then
    return v_existing;
  end if;
  if (select count(*) from public.short_links s where s.ip_hash = p_ip_hash and s.created_at > now() - interval '1 hour') >= 30
     or (select coalesce(sum(s.bytes), 0) from public.short_links s where s.created_at > now() - interval '1 day') > 50 * 1024 * 1024 then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  loop
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    -- Bytes 6 and 8 of a v4 UUID carry fixed version/variant bits: skip them.
    select string_agg(substr(alphabet, 1 + get_byte(v_bytes, i) % 55, 1), '' order by i) into v_code
      from unnest(array[0, 1, 2, 3, 4, 5, 10]) as i;
    begin
      insert into public.short_links (code, hash, ip_hash) values (v_code, p_hash, p_ip_hash);
      return v_code;
    exception when unique_violation then
      -- Either the code was taken (try another) or the same hash was stored concurrently (return its code).
      select s.code into v_existing from public.short_links s where s.hash_md5 = md5(p_hash);
      if v_existing is not null then
        return v_existing;
      end if;
    end;
  end loop;
end;
$$;

create or replace function public.short_link_get(p_code text)
returns text
language sql stable security definer set search_path = '' as $$
  select s.hash from public.short_links s where s.code = p_code;
$$;

revoke all on function public.short_link_create(text, text) from public;
revoke all on function public.short_link_get(text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.short_link_create(text, text) to anon;
    grant execute on function public.short_link_get(text) to anon;
  end if;
end;
$$;
