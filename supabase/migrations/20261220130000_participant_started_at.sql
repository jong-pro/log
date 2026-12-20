-- D-081: a player's newest games, straight from an index. game_participants gains a copy of games.started_at so
-- (player_id, started_at) can be indexed; before this, "newest N games of player X" read and sorted every game the
-- player ever played (39M participant rows, game ids not in time order after the backfill) and cold pages hit the
-- 8 s anon statement timeout.
--
-- Rollout: (1) this migration (instant: nullable column, no rewrite); (2) scripts/db/participant-started-at.sql by
-- hand: batched backfill, then the index built CONCURRENTLY; (3) migration 20261220140000, which creates the same
-- index IF NOT EXISTS (a no-op on production, the index for fresh databases); (4) the web change that reads it.
-- The index is not created here: a plain CREATE INDEX on 39M rows would block the worker's writes while it builds.

alter table public.game_participants add column if not exists started_at timestamptz;

-- New rows copy their game's start time; the trigger below keeps it in step when the game's time changes.
create or replace function private.upsert_tenhou_summary(p_match_key text, p_started_at timestamptz, p_duration smallint,
  p_source text, p_code text, p_players smallint, p_length text, p_lobby text, p_aka boolean, p_kuitan boolean,
  p_speed text, p_names text[], p_pt_tenths integer[], p_rank_deltas integer[])
returns bigint language plpgsql set search_path = '' as $$
declare
  v_ruleset integer := private.tenhou_ruleset_id(p_code, p_players, p_length, p_lobby, p_aka, p_kuitan, p_speed);
  v_game    bigint;
  v_started timestamptz;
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
  returning id, started_at into v_game, v_started;
  if v_game is null then
    select id, started_at into v_game, v_started from public.games where platform = 'tenhou' and match_key = p_match_key;
  end if;

  for i in 1 .. array_length(p_names, 1) loop
    v_player := case when p_names[i] <> 'NoName' then private.tenhou_player_id(p_names[i], p_started_at) end;
    insert into public.game_participants (game_id, placement, player_id, name, result_pt, rank_pt_delta, started_at)
    values (v_game, i, v_player, p_names[i], p_pt_tenths[i] / 10.0, nullif(p_rank_deltas[i], -99999), v_started)
    on conflict (game_id, placement) do update set
      player_id     = excluded.player_id,
      name          = excluded.name,
      result_pt     = excluded.result_pt,
      rank_pt_delta = coalesce(public.game_participants.rank_pt_delta, excluded.rank_pt_delta),
      started_at    = excluded.started_at
    where (public.game_participants.player_id, public.game_participants.name, public.game_participants.result_pt)
            is distinct from (excluded.player_id, excluded.name, excluded.result_pt)
       or (public.game_participants.rank_pt_delta is null and excluded.rank_pt_delta is not null)
       or public.game_participants.started_at is distinct from excluded.started_at;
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
  v_started timestamptz;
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
  returning id, started_at into v_game, v_started;
  if v_game is null then
    select id, started_at into v_game, v_started from public.games where platform = 'tenhou' and match_key = p_match_key;
  end if;

  -- v_started is the game's stored time: a summary's start minute when it came first, else the log's hour.
  for i in 1 .. array_length(p_names, 1) loop
    v_player := case when p_names[i] <> 'NoName' then private.tenhou_player_id(p_names[i], p_started_at) end;
    insert into public.game_participants
      (game_id, placement, seat, player_id, name, final_score, result_pt, rank_before, rating_before, rank_pt_delta, started_at)
    values (v_game, i, p_seats[i], v_player, p_names[i], p_scores[i], p_pt_tenths[i] / 10.0,
            p_dans[i], p_rates[i], nullif(p_rank_deltas[i], -99999), v_started)
    on conflict (game_id, placement) do update set
      seat          = excluded.seat,
      player_id     = excluded.player_id,
      name          = excluded.name,
      final_score   = excluded.final_score,
      result_pt     = excluded.result_pt,
      rank_before   = excluded.rank_before,
      rating_before = excluded.rating_before,
      rank_pt_delta = excluded.rank_pt_delta,
      started_at    = excluded.started_at
    where (public.game_participants.seat, public.game_participants.player_id, public.game_participants.name,
           public.game_participants.final_score, public.game_participants.result_pt, public.game_participants.rank_before,
           public.game_participants.rating_before, public.game_participants.rank_pt_delta, public.game_participants.started_at)
          is distinct from
          (excluded.seat, excluded.player_id, excluded.name, excluded.final_score, excluded.result_pt,
           excluded.rank_before, excluded.rating_before, excluded.rank_pt_delta, excluded.started_at);
  end loop;

  return v_game;
end;
$$;

-- Any change to a game's start time (a summary correcting a full log's hour to the minute, or any later writer)
-- is copied to its participants.
create or replace function private.sync_participant_started_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.game_participants
  set started_at = new.started_at
  where game_id = new.id and started_at is distinct from new.started_at;
  return null;
end;
$$;
drop trigger if exists games_started_at_sync on public.games;
create trigger games_started_at_sync
  after update of started_at on public.games
  for each row when (old.started_at is distinct from new.started_at)
  execute function private.sync_participant_started_at();

-- Backfill for rows written before this migration, a game-id range per transaction (CALL it outside a transaction
-- block so each batch commits). Walks the primary key; safe to stop and re-run.
-- No SET clause: Postgres forbids COMMIT in a procedure that has one; every name below is schema-qualified instead.
create or replace procedure private.backfill_participant_started_at(p_step bigint default 20000, p_from bigint default 0)
language plpgsql as $$
declare
  v_max  bigint;
  v_lo   bigint := p_from;
  v_rows bigint;
begin
  select coalesce(max(id), 0) into v_max from public.games;
  while v_lo <= v_max loop
    update public.game_participants gp
    set started_at = g.started_at
    from public.games g
    where g.id = gp.game_id
      and gp.game_id >= v_lo and gp.game_id < v_lo + p_step
      and gp.started_at is distinct from g.started_at;
    get diagnostics v_rows = row_count;
    raise notice 'games [%, %): % rows', v_lo, v_lo + p_step, v_rows;
    v_lo := v_lo + p_step;
    commit;
  end loop;
end;
$$;
revoke all on procedure private.backfill_participant_started_at(bigint, bigint) from public;
