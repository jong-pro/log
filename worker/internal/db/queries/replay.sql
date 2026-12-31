-- name: QueueRankReplayForGames :exec
-- Queue these games' players who have a full log (D-070, D-086); deferred = archive ingest, released when its run completes.
SELECT private.queue_rank_replay(sqlc.arg(game_ids)::bigint[], sqlc.arg(deferred)::boolean);

-- name: ReleaseDeferredReplays :one
SELECT private.release_deferred_replays()::bigint AS released;

-- name: QueueRankReplayAll :execrows
-- Every player with a full log; nothing can be known about the others' ranks (D-086).
INSERT INTO private.rank_replay_queue (player_id)
SELECT p.id FROM public.players p
WHERE p.platform = 'tenhou' AND EXISTS (SELECT 1 FROM private.hand_player_stats h WHERE h.player_id = p.id)
ON CONFLICT (player_id) DO NOTHING;

-- name: ClaimRankReplay :many
-- Takes the most important batch of queued players (D-070 order; matches rank_replay_queue_order_idx);
-- run inside the transaction that writes their results.
DELETE FROM private.rank_replay_queue
WHERE player_id IN (
  SELECT q.player_id FROM private.rank_replay_queue q
  WHERE NOT q.deferred
  ORDER BY q.watched DESC, ((q.last_game AT TIME ZONE 'Asia/Tokyo')::date) DESC NULLS LAST,
           q.co_claimed DESC NULLS LAST, q.last_game DESC NULLS LAST
  LIMIT sqlc.arg(batch)::int
  FOR UPDATE SKIP LOCKED)
RETURNING player_id;

-- name: ListReplayGames :many
SELECT gp.player_id, gp.game_id, gp.placement, gp.rank_before, r.players, r.lobby, r.length,
       gp.est_rank_after, gp.est_pt_min, gp.est_pt_max, gp.rank_event, gp.rank_pt_delta
FROM public.game_participants gp
JOIN public.games g ON g.id = gp.game_id
JOIN public.rulesets r ON r.id = g.ruleset_id
WHERE gp.player_id = ANY(sqlc.arg(player_ids)::bigint[]) AND g.platform = 'tenhou'
ORDER BY gp.player_id, r.players, g.started_at, g.id;

-- name: WriteReplayResults :exec
-- Arrays are parallel; -99999 / '' mean unknown (null).
UPDATE public.game_participants gp SET
  est_rank_after = nullif(u.rank_after, -99999),
  est_pt_min     = nullif(u.pt_min, -99999),
  est_pt_max     = nullif(u.pt_max, -99999),
  rank_event     = nullif(u.event, ''),
  rank_pt_delta  = coalesce(nullif(u.delta, -99999), gp.rank_pt_delta)
FROM (SELECT unnest(sqlc.arg(game_ids)::bigint[]) AS game_id, unnest(sqlc.arg(placements)::smallint[]) AS placement,
             unnest(sqlc.arg(rank_after)::integer[]) AS rank_after, unnest(sqlc.arg(pt_min)::integer[]) AS pt_min,
             unnest(sqlc.arg(pt_max)::integer[]) AS pt_max, unnest(sqlc.arg(events)::text[]) AS event,
             unnest(sqlc.arg(deltas)::integer[]) AS delta) u
WHERE gp.game_id = u.game_id AND gp.placement = u.placement
  -- Only rows whose replayed values change (normally just the newest games): avoids rewriting a
  -- player's whole history on every replay (D-063).
  AND (gp.est_rank_after, gp.est_pt_min, gp.est_pt_max, gp.rank_event, gp.rank_pt_delta)
      IS DISTINCT FROM (nullif(u.rank_after, -99999), nullif(u.pt_min, -99999), nullif(u.pt_max, -99999),
                        nullif(u.event, ''), coalesce(nullif(u.delta, -99999), gp.rank_pt_delta));
