-- The Mahjong Soul token moves to the web app's environment (MAJSOUL_TOKEN), so the database keeps only the key's
-- hash, the time of the last fetch and the saved records (D-084).
drop function if exists public.majsoul_set_token(text, jsonb);
drop function if exists public.majsoul_token_refused(text, jsonb);

-- What to do for a game: {record} when saved; {wait: seconds} when another game was fetched under a minute ago; else
-- {fetch: true}, having claimed the minute. The claim is one UPDATE on one row, so two requests can't both get it. A
-- fetch that then fails still used its minute.
create or replace function public.majsoul_claim(p_key text, p_game text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_record text;
  v_last timestamptz;
begin
  perform public.majsoul_check_key(p_key);
  select r.record into v_record from public.majsoul_records r where r.game_id = p_game;
  if v_record is not null then
    return jsonb_build_object('record', v_record);
  end if;
  update public.majsoul_fetch f set last_fetch = clock_timestamp()
   where f.last_fetch is null or f.last_fetch <= clock_timestamp() - interval '60 seconds';
  if found then
    return jsonb_build_object('fetch', true);
  end if;
  select f.last_fetch into v_last from public.majsoul_fetch f;
  return jsonb_build_object('wait', greatest(1, ceil(extract(epoch from v_last + interval '60 seconds' - clock_timestamp())))::int);
end;
$$;

alter table public.majsoul_fetch drop column if exists token, drop column if exists token_ok;
