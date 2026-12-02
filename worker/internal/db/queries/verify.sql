-- name: GetTenhouIDVerification :one
SELECT id, user_id, tenhou_id, status FROM private.tenhou_id_verifications WHERE id = $1;

-- name: FinishTenhouIDVerification :exec
-- Always erases the ID (D-053).
UPDATE private.tenhou_id_verifications
SET tenhou_id = NULL, status = sqlc.arg(status)::text, error = sqlc.narg(error)::text,
    player_name = sqlc.narg(player_name)::text, finished_at = now()
WHERE id = sqlc.arg(id);

-- name: UpsertTenhouPlayerByName :one
INSERT INTO public.players (platform, platform_key, display_name, first_seen_at, last_seen_at)
VALUES ('tenhou', sqlc.arg(name)::text, sqlc.arg(name)::text, now(), now())
ON CONFLICT (platform, platform_key) DO UPDATE SET platform_key = excluded.platform_key
RETURNING id;

-- name: RevokeOtherVerifiedClaims :exec
-- A stronger proof (ID) revokes another user's verified claim on the same player (D-011).
UPDATE public.player_claims SET status = 'revoked'
WHERE player_id = sqlc.arg(player_id) AND status = 'verified' AND user_id <> sqlc.arg(user_id);

-- name: DeleteUserPlayerClaim :exec
-- Replaced by the verified claim; the user's other accounts on the platform stay (D-066).
DELETE FROM public.player_claims WHERE user_id = $1 AND player_id = $2;

-- name: InsertVerifiedClaim :exec
INSERT INTO public.player_claims (user_id, player_id, platform, status, method, verified_at)
VALUES ($1, $2, $3, 'verified', $4, now());
