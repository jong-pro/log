-- Log links on a player's page (D-057; visibility D-051 + per-page evaluation D-029, #31).
-- Returns the stored Tenhou log id (and the player's seat, for the viewer's ?tw=) of each of the given
-- games that the current viewer may reach from player p_player's page:
--   * anyone, when the player has a VERIFIED claim whose owner's log visibility is Public;
--   * the player's own claimant (any open claim), whatever the setting.
-- Unclaimed players' logs are not linked (D-007). Log ids never leave the database otherwise.
create function public.tenhou_log_links(p_player bigint, p_game_ids bigint[])
returns table (game_id bigint, log_id text, seat smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select l.game_id, l.log_id, gp.seat
  from private.tenhou_logs l
  join public.game_participants gp on gp.game_id = l.game_id and gp.player_id = p_player
  where l.status = 'stored'
    and l.game_id = any(p_game_ids[1:200])
    and (
      exists (select 1 from public.player_claims c join public.profiles pr on pr.user_id = c.user_id
              where c.player_id = p_player and c.status = 'verified' and pr.log_visibility = 'public')
      or exists (select 1 from public.player_claims c
                 where c.player_id = p_player and c.user_id = auth.uid()
                   and c.status in ('unverified', 'pending', 'verified'))
    );
$$;

revoke all on function public.tenhou_log_links(bigint, bigint[]) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.tenhou_log_links(bigint, bigint[]) to %I', r);
    end if;
  end loop;
end;
$$;
