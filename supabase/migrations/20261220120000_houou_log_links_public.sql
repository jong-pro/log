-- D-080 (amends D-057): Houou (鳳凰卓) logs are linked for every viewer. Tenhou itself lists every Houou game with its
-- log link (scc), so a link on jong.pro reveals nothing new, whatever the player's claim or log visibility. Other
-- lobbies keep D-057: anyone when the player has a verified claim with Public visibility, the claimant always.
create or replace function public.tenhou_log_links(p_player bigint, p_game_ids bigint[])
returns table (game_id bigint, log_id text, seat smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select l.game_id, l.log_id, gp.seat
  from private.tenhou_logs l
  join public.game_participants gp on gp.game_id = l.game_id and gp.player_id = p_player
  join public.games g on g.id = l.game_id
  join public.rulesets r on r.id = g.ruleset_id
  where l.status = 'stored'
    and l.game_id = any(p_game_ids[1:200])
    and (
      r.lobby = 'houou'
      or exists (select 1 from public.player_claims c join public.profiles pr on pr.user_id = c.user_id
                 where c.player_id = p_player and c.status = 'verified' and pr.log_visibility = 'public')
      or exists (select 1 from public.player_claims c
                 where c.player_id = p_player and c.user_id = auth.uid()
                   and c.status in ('unverified', 'pending', 'verified'))
    );
$$;
