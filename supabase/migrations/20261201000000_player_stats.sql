-- Player statistics (#20, docs/design/storage/statistics-model.md §3–4).
-- Summary tier from game_participants (all games); per-hand tier from private.hand_player_stats
-- (full logs only) with coverage. Aggregates are public (D-030); the per-hand rows stay private.

alter table private.hand_player_stats
  add column riichi_turn    smallint,   -- own draws at the riichi declaration (null = no riichi)
  add column win_turn       smallint,   -- own draws at the win (null = no win)
  add column riichi_chasing boolean,    -- declared after another player's riichi
  add column riichi_chased  boolean;    -- another player declared riichi afterwards

-- Tenhou yaku ids used below: 2 一発, 21 両立直, 53 裏ドラ (stored only when worth ≥ 1 han).
-- Returns one object per mode (3p / 4p) the player has games in:
--   { players, games, placements[], avg_placement, top2, avg_pt, total_pt,
--     full_games, hands, bust, hand: { <stat>: [numerator, denominator] | value, … } }
-- Rates are returned as [numerator, denominator] so the UI can show sample sizes; averages as numbers.
create function public.tenhou_player_stats(p_player bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with g as (
    select r.players, gp.placement, gp.result_pt, gp.final_score, ga.has_full_log, ga.id as game_id, gp.seat
    from public.game_participants gp
    join public.games ga on ga.id = gp.game_id
    join public.rulesets r on r.id = ga.ruleset_id
    where gp.player_id = p_player and ga.platform = 'tenhou'
  ),
  summary as (
    select players,
           count(*) as games,
           jsonb_build_array(count(*) filter (where placement = 1), count(*) filter (where placement = 2),
                             count(*) filter (where placement = 3), count(*) filter (where placement = 4)) as placements,
           round(avg(placement), 3) as avg_placement,
           count(*) filter (where placement <= 2) as top2,
           round(avg(result_pt), 2) as avg_pt,
           sum(result_pt) as total_pt,
           count(*) filter (where has_full_log) as full_games,
           count(*) filter (where has_full_log and final_score < 0) as bust
    from g group by players
  ),
  h as (
    select g.players, s.*, hd.outcome, (hd.dealer_seat = s.seat) as dealer
    from g
    join private.hand_player_stats s on s.game_id = g.game_id and s.seat = g.seat
    join private.hands hd on hd.game_id = s.game_id and hd.hand_index = s.hand_index
    where g.has_full_log
  ),
  per_hand as (
    select players,
           count(*) as hands,
           jsonb_build_object(
             'win',            jsonb_build_array(count(*) filter (where won), count(*)),
             'deal_in',        jsonb_build_array(count(*) filter (where dealt_in), count(*)),
             'tsumo',          jsonb_build_array(count(*) filter (where won_by = 'tsumo'), count(*) filter (where won)),
             'riichi',         jsonb_build_array(count(*) filter (where riichi), count(*)),
             'call',           jsonb_build_array(count(*) filter (where called), count(*)),
             'dama',           jsonb_build_array(count(*) filter (where won and not riichi and not called), count(*) filter (where won)),
             'draw',           jsonb_build_array(count(*) filter (where outcome = 'draw'), count(*)),
             'tenpai_at_draw', jsonb_build_array(count(*) filter (where tenpai_at_draw), count(*) filter (where outcome = 'draw')),
             'avg_win_turn',   round(avg(win_turn) filter (where won and win_turn > 0), 2),
             'riichi_win',     jsonb_build_array(count(*) filter (where riichi and won), count(*) filter (where riichi)),
             'riichi_deal_in', jsonb_build_array(count(*) filter (where riichi and dealt_in), count(*) filter (where riichi)),
             'first_riichi',   jsonb_build_array(count(*) filter (where riichi and riichi_chasing = false), count(*) filter (where riichi and riichi_chasing is not null)),
             'chasing_riichi', jsonb_build_array(count(*) filter (where riichi_chasing), count(*) filter (where riichi and riichi_chasing is not null)),
             'chased',         jsonb_build_array(count(*) filter (where riichi_chased), count(*) filter (where riichi and riichi_chased is not null)),
             'avg_riichi_turn', round(avg(riichi_turn) filter (where riichi and riichi_turn > 0), 2),
             'ippatsu',        jsonb_build_array(count(*) filter (where riichi and won and 2 = any(yaku)), count(*) filter (where riichi and won)),
             'uradora',        jsonb_build_array(count(*) filter (where riichi and won and 53 = any(yaku)), count(*) filter (where riichi and won)),
             'call_win',       jsonb_build_array(count(*) filter (where called and won), count(*) filter (where called)),
             'call_deal_in',   jsonb_build_array(count(*) filter (where called and dealt_in), count(*) filter (where called)),
             'dealer_win',     jsonb_build_array(count(*) filter (where dealer and won), count(*) filter (where dealer)),
             'avg_win_value',  round(avg(win_value) filter (where won)),
             'avg_deal_in_value', round(avg(deal_in_value) filter (where dealt_in)),
             'avg_han',        round(avg(han) filter (where won and han < 13), 2),
             'mangan_plus',    jsonb_build_array(count(*) filter (where won and (han >= 5 or (han = 4 and fu >= 40) or (han = 3 and fu >= 70))), count(*) filter (where won)),
             'yakuman',        count(*) filter (where won and han >= 13),
             'double_riichi',  count(*) filter (where won and 21 = any(yaku)),
             'avg_hand_delta', round(avg(score_delta))
           ) as stats
    from h group by players
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'players', s.players, 'games', s.games, 'placements', s.placements,
             'avg_placement', s.avg_placement, 'top2', s.top2, 'avg_pt', s.avg_pt, 'total_pt', s.total_pt,
             'full_games', s.full_games, 'bust', s.bust,
             'hands', coalesce(p.hands, 0), 'hand', p.stats)
           order by s.players desc), '[]'::jsonb)
  from summary s left join per_hand p using (players);
$$;

revoke all on function public.tenhou_player_stats(bigint) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.tenhou_player_stats(bigint) to %I', r);
    end if;
  end loop;
end;
$$;

-- Submission status list for the standalone Submit logs page (#29): add the game's time and room.
drop function public.my_log_submissions(int);
create function public.my_log_submissions(p_limit int default 50)
returns table (log_id text, submitted_at timestamptz, status text, reject_reason text, game_id bigint,
               started_at timestamptz, players smallint, length text, lobby text, speed text)
language sql security definer set search_path = '' stable as $$
  select s.external_game_id, s.created_at, coalesce(l.status, 'queued'), l.reject_reason, l.game_id,
         g.started_at, r.players, r.length, r.lobby, r.speed
  from public.log_submissions s
  left join private.tenhou_logs l on l.log_id = s.external_game_id
  left join public.games g on g.id = l.game_id
  left join public.rulesets r on r.id = g.ruleset_id
  where s.user_id = auth.uid() and s.platform = 'tenhou'
  order by s.created_at desc
  limit least(p_limit, 200);
$$;
revoke all on function public.my_log_submissions(int) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.my_log_submissions(int) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.my_log_submissions(int) to authenticated;
  end if;
end;
$$;
