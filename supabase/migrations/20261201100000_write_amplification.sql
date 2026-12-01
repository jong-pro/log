-- Cut write amplification (D-063), measured during the one-year backfill:
-- * rulesets: 37 live rows, ~29k dead — every result line rewrote its ruleset (`do update set code = code`);
-- * players: ~96k dead of ~250k — first/last seen rewritten even when unchanged;
-- * games / participants: rewritten whenever a grown hourly file was re-read (up to 3×/hour), even unchanged;
-- * game_participants: no free space per page, so every update was non-HOT (new index entries, bloat);
-- * games_started_at_idx: 118 MB, used 14 times; rank_replay_queue had no index for its ORDER BY queued_at.
-- Behaviour is unchanged: the functions return the same ids and store the same values; they only skip no-op writes.

-- Ruleset id for a Tenhou rule code: looked up, inserted only the first time, never rewritten.
create function private.tenhou_ruleset_id(p_code text, p_players smallint, p_length text, p_lobby text,
                                          p_aka boolean, p_kuitan boolean, p_speed text) returns integer
language plpgsql set search_path = '' as $$
declare v_id integer;
begin
  select id into v_id from public.rulesets where platform = 'tenhou' and code = p_code;
  if v_id is null then
    insert into public.rulesets (platform, code, players, length, lobby, ranked, aka, kuitan, speed)
    values ('tenhou', p_code, p_players, p_length, p_lobby, true, p_aka, p_kuitan, p_speed)
    on conflict (platform, code) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.rulesets where platform = 'tenhou' and code = p_code;
    end if;
  end if;
  return v_id;
end;
$$;

-- Player id for a Tenhou name; first/last seen are only written when they actually widen.
create function private.tenhou_player_id(p_name text, p_at timestamptz) returns bigint
language plpgsql set search_path = '' as $$
declare v_id bigint;
begin
  insert into public.players (platform, platform_key, display_name, first_seen_at, last_seen_at)
  values ('tenhou', p_name, p_name, p_at, p_at)
  on conflict (platform, platform_key) do update set
    first_seen_at = least(public.players.first_seen_at, excluded.first_seen_at),
    last_seen_at  = greatest(public.players.last_seen_at, excluded.last_seen_at)
  where public.players.first_seen_at > excluded.first_seen_at or public.players.last_seen_at < excluded.last_seen_at
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.players where platform = 'tenhou' and platform_key = p_name;
  end if;
  return v_id;
end;
$$;

create or replace function private.upsert_tenhou_summary(p_match_key text, p_started_at timestamptz, p_duration smallint,
  p_source text, p_code text, p_players smallint, p_length text, p_lobby text, p_aka boolean, p_kuitan boolean,
  p_speed text, p_names text[], p_pt_tenths integer[], p_rank_deltas integer[])
returns bigint language plpgsql set search_path = '' as $$
declare
  v_ruleset integer := private.tenhou_ruleset_id(p_code, p_players, p_length, p_lobby, p_aka, p_kuitan, p_speed);
  v_game    bigint;
  v_player  bigint;
  i         integer;
begin
  insert into public.games (platform, ruleset_id, match_key, started_at, duration_min, sources)
  values ('tenhou', v_ruleset, p_match_key, p_started_at, p_duration, array[p_source])
  on conflict (platform, match_key) do update set
    duration_min = coalesce(public.games.duration_min, excluded.duration_min),
    started_at   = excluded.started_at,   -- summaries carry the start minute; full logs only the hour
    sources      = (select array(select distinct unnest(public.games.sources || excluded.sources) order by 1)),
    updated_at   = now()
  where public.games.started_at is distinct from excluded.started_at
     or not (public.games.sources @> excluded.sources)
     or (public.games.duration_min is null and excluded.duration_min is not null)
  returning id into v_game;
  if v_game is null then
    select id into v_game from public.games where platform = 'tenhou' and match_key = p_match_key;
  end if;

  for i in 1 .. array_length(p_names, 1) loop
    v_player := case when p_names[i] <> 'NoName' then private.tenhou_player_id(p_names[i], p_started_at) end;
    insert into public.game_participants (game_id, placement, player_id, name, result_pt, rank_pt_delta)
    values (v_game, i, v_player, p_names[i], p_pt_tenths[i] / 10.0, nullif(p_rank_deltas[i], -99999))
    on conflict (game_id, placement) do update set
      player_id     = excluded.player_id,
      name          = excluded.name,
      result_pt     = excluded.result_pt,
      rank_pt_delta = coalesce(public.game_participants.rank_pt_delta, excluded.rank_pt_delta)
    where (public.game_participants.player_id, public.game_participants.name, public.game_participants.result_pt)
            is distinct from (excluded.player_id, excluded.name, excluded.result_pt)
       or (public.game_participants.rank_pt_delta is null and excluded.rank_pt_delta is not null);
  end loop;

  return v_game;
end;
$$;

create or replace function private.upsert_tenhou_full_log(p_match_key text, p_started_at timestamptz, p_code text,
  p_players smallint, p_length text, p_lobby text, p_aka boolean, p_kuitan boolean, p_speed text, p_names text[],
  p_pt_tenths integer[], p_rank_deltas integer[], p_seats integer[], p_scores integer[], p_dans integer[], p_rates numeric[])
returns bigint language plpgsql set search_path = '' as $$
declare
  v_ruleset integer := private.tenhou_ruleset_id(p_code, p_players, p_length, p_lobby, p_aka, p_kuitan, p_speed);
  v_game    bigint;
  v_player  bigint;
  i         integer;
begin
  insert into public.games (platform, ruleset_id, match_key, started_at, sources, has_full_log)
  values ('tenhou', v_ruleset, p_match_key, p_started_at, array['log'], true)
  on conflict (platform, match_key) do update set
    has_full_log = true,
    sources      = (select array(select distinct unnest(public.games.sources || excluded.sources) order by 1)),
    updated_at   = now()
  where not public.games.has_full_log or not (public.games.sources @> excluded.sources)
  returning id into v_game;
  if v_game is null then
    select id into v_game from public.games where platform = 'tenhou' and match_key = p_match_key;
  end if;

  for i in 1 .. array_length(p_names, 1) loop
    v_player := case when p_names[i] <> 'NoName' then private.tenhou_player_id(p_names[i], p_started_at) end;
    insert into public.game_participants
      (game_id, placement, seat, player_id, name, final_score, result_pt, rank_before, rating_before, rank_pt_delta)
    values (v_game, i, p_seats[i], v_player, p_names[i], p_scores[i], p_pt_tenths[i] / 10.0,
            p_dans[i], p_rates[i], nullif(p_rank_deltas[i], -99999))
    on conflict (game_id, placement) do update set
      seat          = excluded.seat,
      player_id     = excluded.player_id,
      name          = excluded.name,
      final_score   = excluded.final_score,
      result_pt     = excluded.result_pt,
      rank_before   = excluded.rank_before,
      rating_before = excluded.rating_before,
      rank_pt_delta = excluded.rank_pt_delta
    where (public.game_participants.seat, public.game_participants.player_id, public.game_participants.name,
           public.game_participants.final_score, public.game_participants.result_pt, public.game_participants.rank_before,
           public.game_participants.rating_before, public.game_participants.rank_pt_delta)
          is distinct from
          (excluded.seat, excluded.player_id, excluded.name, excluded.final_score, excluded.result_pt,
           excluded.rank_before, excluded.rating_before, excluded.rank_pt_delta);
  end loop;

  return v_game;
end;
$$;

revoke all on function private.tenhou_ruleset_id(text, smallint, text, text, boolean, boolean, text) from public;
revoke all on function private.tenhou_player_id(text, timestamptz) from public;

-- Room for in-place (HOT) updates of rank columns; applies to pages written from now on.
alter table public.game_participants set (fillfactor = 85);

drop index if exists public.games_started_at_idx;
create index if not exists rank_replay_queue_queued_idx on private.rank_replay_queue (queued_at);
