package ingest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/joshk0/anyriichi/worker/internal/db"
	"github.com/joshk0/anyriichi/worker/internal/queue"
	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

// JobVerifyTenhouID is the queue kind for one Tenhou ID verification (D-053). Payload:
// {"request_id": n}. The ID itself is only in private.tenhou_id_verifications and is erased after
// the single attempt, whatever its outcome; it is never logged.
const JobVerifyTenhouID = "tenhou.verify_id"

// tenhouErrLoggedIn is Tenhou's ERR code when the account already has a session (observed
// 2026-11-30 with the owner's account logged in in a browser; the existing session is kept).
const tenhouErrLoggedIn = "1004"

// AccountNamer looks up the account name for a Tenhou ID (tenhou.LoginClient in production).
type AccountNamer interface {
	AccountName(ctx context.Context, id string) (string, error)
}

type TenhouIDVerifier struct {
	pool  *pgxpool.Pool
	q     *db.Queries
	login AccountNamer
	log   *slog.Logger
}

func NewTenhouIDVerifier(pool *pgxpool.Pool, login AccountNamer, log *slog.Logger) *TenhouIDVerifier {
	return &TenhouIDVerifier{pool: pool, q: db.New(pool), login: login, log: log.With("component", "tenhou-verify")}
}

type verifyPayload struct {
	RequestID int64 `json:"request_id"`
}

// Verification error codes shown to the user (web maps them to messages).
const (
	verifyErrRejected = "rejected"          // Tenhou refused the ID (unknown or invalid)
	verifyErrLoggedIn = "already_logged_in" // ERR 1004: the account is logged in elsewhere (D-053)
	verifyErrNoName   = "no_account"        // ID has no account name (guest)
	verifyErrNetwork  = "unavailable"
)

// Handle is the queue handler. Jobs run once (max_attempts 1): a retry would need the erased ID.
func (v *TenhouIDVerifier) Handle(ctx context.Context, job queue.Job) error {
	var p verifyPayload
	if err := json.Unmarshal(job.Payload, &p); err != nil || p.RequestID == 0 {
		return queue.Permanent(fmt.Errorf("bad payload"))
	}
	req, err := v.q.GetTenhouIDVerification(ctx, p.RequestID)
	if err != nil {
		return queue.Permanent(fmt.Errorf("request %d: %w", p.RequestID, err))
	}
	log := v.log.With("request_id", p.RequestID)
	if req.Status != "queued" || req.TenhouID == nil {
		return nil
	}
	finish := func(status string, errCode, name *string) error {
		return v.q.FinishTenhouIDVerification(context.WithoutCancel(ctx),
			db.FinishTenhouIDVerificationParams{ID: p.RequestID, Status: status, Error: errCode, PlayerName: name})
	}

	name, lerr := v.login.AccountName(ctx, *req.TenhouID)
	if lerr != nil {
		code := verifyErrNetwork
		var rej *tenhou.LoginRejectedError
		switch {
		case errors.As(lerr, &rej):
			code = verifyErrRejected
			if rej.Code == tenhouErrLoggedIn {
				code = verifyErrLoggedIn
			}
			log.Info("tenhou id rejected", "code", rej.Code)
		case errors.Is(lerr, tenhou.ErrNoAccountName):
			code = verifyErrNoName
		default:
			log.Warn("tenhou id verification failed", "err", lerr)
		}
		if err := finish("failed", &code, nil); err != nil {
			return err
		}
		return queue.Permanent(lerr)
	}

	tx, err := v.pool.Begin(ctx)
	if err != nil {
		_ = finish("failed", ptr(verifyErrNetwork), nil)
		return queue.Permanent(err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	qtx := v.q.WithTx(tx)
	playerID, err := qtx.UpsertTenhouPlayerByName(ctx, name)
	if err == nil {
		err = qtx.RevokeOtherVerifiedClaims(ctx, db.RevokeOtherVerifiedClaimsParams{PlayerID: playerID, UserID: req.UserID})
	}
	if err == nil {
		err = qtx.DeleteUserPlatformClaim(ctx, db.DeleteUserPlatformClaimParams{UserID: req.UserID, Platform: "tenhou"})
	}
	if err == nil {
		m := "id_secret"
		err = qtx.InsertVerifiedClaim(ctx, db.InsertVerifiedClaimParams{UserID: req.UserID, PlayerID: playerID, Platform: "tenhou", Method: &m})
	}
	if err == nil {
		err = qtx.FinishTenhouIDVerification(ctx, db.FinishTenhouIDVerificationParams{ID: p.RequestID, Status: "verified", PlayerName: &name})
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		_ = finish("failed", ptr(verifyErrNetwork), nil)
		return queue.Permanent(err)
	}
	log.Info("tenhou id verified", "player_id", playerID)
	return nil
}

func ptr[T any](v T) *T { return &v }
