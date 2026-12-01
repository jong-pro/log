-- A log that failed with "not found" is fetched again when someone submits it again (the extension used to submit
-- games at their start, before Tenhou had the log; D-061 follow-up). Other known logs stay a no-op on resubmission.

create or replace function private.submit_logs_for(p_user uuid, p_ids text[], p_source text)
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
    if not coalesce(v_new, false) then
      -- Known but never fetched because Tenhou answered 404 (e.g. submitted while the game was still being
      -- played): fetch it again now. Anything else already known stays a no-op.
      update private.tenhou_logs set status = 'queued', reject_reason = null, updated_at = now()
      where tenhou_logs.log_id = v_id and tenhou_logs.status = 'failed' and tenhou_logs.reject_reason = 'not_found'
      returning true into v_new;
    end if;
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
