-- Log submission rules (D-060): a linked Tenhou name is required to submit; a stored log that doesn't
-- include the submitter's linked name is kept (it adds to the other players' stats) but is shown to the
-- submitter as "not in this game" and never counts toward their verification (verify_claims_by_log_count
-- and my_tenhou_link already count only logs containing the claimed player). Re-submitting a log that is
-- already known only records the association (status "duplicate"); it is never fetched again.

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
  -- Only registered players submit, and only after choosing their Tenhou name (D-060).
  if not exists (select 1 from public.player_claims where user_id = v_user and platform = 'tenhou'
                 and status in ('unverified', 'pending', 'verified')) then
    raise exception 'link a tenhou name first' using errcode = 'P0001';
  end if;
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

create or replace function public.my_log_submissions(p_limit int default 50)
returns table (log_id text, submitted_at timestamptz, status text, reject_reason text, game_id bigint,
               started_at timestamptz, players smallint, length text, lobby text, speed text)
language sql security definer set search_path = '' stable as $$
  select s.external_game_id, s.created_at,
         case
           when l.status = 'stored' and not exists (
             select 1 from public.player_claims c
             join public.game_participants gp on gp.game_id = l.game_id and gp.player_id = c.player_id
             where c.user_id = s.user_id and c.platform = 'tenhou' and c.status in ('unverified', 'pending', 'verified'))
           then 'not_in_game'
           else coalesce(l.status, 'queued')
         end,
         l.reject_reason, l.game_id, g.started_at, r.players, r.length, r.lobby, r.speed
  from public.log_submissions s
  left join private.tenhou_logs l on l.log_id = s.external_game_id
  left join public.games g on g.id = l.game_id
  left join public.rulesets r on r.id = g.ruleset_id
  where s.user_id = auth.uid() and s.platform = 'tenhou'
  order by s.created_at desc
  limit least(p_limit, 200);
$$;
