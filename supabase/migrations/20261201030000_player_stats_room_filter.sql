-- Room filter for player stats: optional lobby (ippan | joukyuu | tokujou | houou) and length (east | south).
drop function public.tenhou_player_stats(bigint);
create function public.tenhou_player_stats(p_player bigint, p_lobby text default null, p_length text default null)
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
      and (p_lobby is null or r.lobby = p_lobby) and (p_length is null or r.length = p_length)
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

revoke all on function public.tenhou_player_stats(bigint, text, text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.tenhou_player_stats(bigint, text, text) to %I', r);
    end if;
  end loop;
end;
$$;
