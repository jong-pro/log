-- Submit page (D-079): a summary of the user's submissions, problems from the last days, and recent games without
-- a full log. Each RPC is bounded by date or reads only counts, so the page no longer lists the submission history
-- or computes per-hand stats (tenhou_player_stats) just to show coverage.

create index log_submissions_user_created_idx on public.log_submissions (user_id, created_at desc);

-- Counts over every submission: submitted, stored (and the game includes one of the user's Tenhou names), still
-- fetching, and with a problem (fetch failed, not accepted, or the game doesn't include the user).
create function public.my_submission_summary()
returns table (submitted bigint, stored bigint, queued bigint, problems bigint)
language sql security definer set search_path = '' stable as $$
  with me as (
    select c.player_id from public.player_claims c
    where c.user_id = auth.uid() and c.platform = 'tenhou' and c.status in ('unverified', 'pending', 'verified')
  ),
  x as (
    select case
             when l.status = 'stored' and not exists (
               select 1 from public.game_participants gp join me on me.player_id = gp.player_id
               where gp.game_id = l.game_id)
             then 'not_in_game'
             else coalesce(l.status, 'queued')
           end as st
    from public.log_submissions s
    left join private.tenhou_logs l on l.log_id = s.external_game_id
    where s.user_id = auth.uid() and s.platform = 'tenhou'
  )
  select count(*),
         count(*) filter (where st = 'stored'),
         count(*) filter (where st = 'queued'),
         count(*) filter (where st in ('failed', 'rejected', 'not_in_game'))
  from x;
$$;

-- Submissions from the last p_days days (1–30) that have a problem, newest first.
create function public.my_submission_problems(p_days int default 7, p_limit int default 50)
returns table (log_id text, submitted_at timestamptz, status text, reject_reason text,
               started_at timestamptz, players smallint, length text, lobby text, speed text)
language sql security definer set search_path = '' stable as $$
  with me as (
    select c.player_id from public.player_claims c
    where c.user_id = auth.uid() and c.platform = 'tenhou' and c.status in ('unverified', 'pending', 'verified')
  ),
  x as (
    select s.external_game_id as log_id, s.created_at as submitted_at,
           case
             when l.status = 'stored' and not exists (
               select 1 from public.game_participants gp join me on me.player_id = gp.player_id
               where gp.game_id = l.game_id)
             then 'not_in_game'
             else coalesce(l.status, 'queued')
           end as status,
           l.reject_reason, g.started_at, r.players, r.length, r.lobby, r.speed
    from public.log_submissions s
    left join private.tenhou_logs l on l.log_id = s.external_game_id
    left join public.games g on g.id = l.game_id
    left join public.rulesets r on r.id = g.ruleset_id
    where s.user_id = auth.uid() and s.platform = 'tenhou'
      and s.created_at > now() - make_interval(days => least(greatest(p_days, 1), 30))
  )
  select * from x
  where x.status in ('failed', 'rejected', 'not_in_game')
  order by x.submitted_at desc
  limit least(greatest(p_limit, 1), 200);
$$;

-- Games of the user's Tenhou names (any open claim) from the last p_days days (1–60) that have no full log, newest
-- first: when, which room, the user's name, place and ±pt, and the other players in finishing order, so the user can
-- find the game in Tenhou's log list. Reads each claimed player's games through game_participants_player_idx.
create function public.my_games_without_logs(p_days int default 14, p_limit int default 20)
returns table (game_id bigint, started_at timestamptz, players smallint, length text, lobby text, speed text,
               name text, placement smallint, result_pt numeric, others text[])
language sql security definer set search_path = '' stable as $$
  with me as (
    select c.player_id from public.player_claims c
    where c.user_id = auth.uid() and c.platform = 'tenhou' and c.status in ('unverified', 'pending', 'verified')
  ),
  mine as (
    select distinct on (g.id) g.id, g.started_at, g.ruleset_id, gp.name, gp.placement, gp.result_pt
    from me
    join public.game_participants gp on gp.player_id = me.player_id
    join public.games g on g.id = gp.game_id
    where g.platform = 'tenhou' and not g.has_full_log
      and g.started_at > now() - make_interval(days => least(greatest(p_days, 1), 60))
    order by g.id, gp.placement
  )
  select m.id, m.started_at, r.players, r.length, r.lobby, r.speed, m.name, m.placement, m.result_pt,
         array(select o.name from public.game_participants o
               where o.game_id = m.id and o.placement <> m.placement order by o.placement)
  from mine m
  join public.rulesets r on r.id = m.ruleset_id
  order by m.started_at desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- Log coverage across the user's Tenhou names: games with a full log ÷ all games we know of, per player count.
create function public.my_log_coverage()
returns table (players smallint, games bigint, full_games bigint)
language sql security definer set search_path = '' stable as $$
  with me as (
    select c.player_id from public.player_claims c
    where c.user_id = auth.uid() and c.platform = 'tenhou' and c.status in ('unverified', 'pending', 'verified')
  )
  select r.players, count(distinct g.id), count(distinct g.id) filter (where g.has_full_log)
  from me
  join public.game_participants gp on gp.player_id = me.player_id
  join public.games g on g.id = gp.game_id
  join public.rulesets r on r.id = g.ruleset_id
  where g.platform = 'tenhou'
  group by r.players
  order by r.players desc;
$$;

revoke all on function public.my_submission_summary() from public, anon;
revoke all on function public.my_submission_problems(int, int) from public, anon;
revoke all on function public.my_games_without_logs(int, int) from public, anon;
revoke all on function public.my_log_coverage() from public, anon;
grant execute on function public.my_submission_summary() to authenticated;
grant execute on function public.my_submission_problems(int, int) to authenticated;
grant execute on function public.my_games_without_logs(int, int) to authenticated;
grant execute on function public.my_log_coverage() to authenticated;
