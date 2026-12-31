package ingest

import (
	"context"
	"fmt"
	"time"

	"github.com/joshk0/anyriichi/worker/internal/db"
	"github.com/joshk0/anyriichi/worker/internal/rules"
)

// Small enough that one batch holds the write lock only briefly (a submitted log waits for at most one
// batch) and stays light on the database: 100-player batches of cold histories took ~16 s to read and ~18 s to
// write in production (2026-12-07), so each minute's run overran its budget and replay dominated the load.
const replayBatch = 25

// ReplayRanks replays dan/pt for queued players (rules.ReplayTenhou), most important first (D-070), and
// writes the results to game_participants in batches, until the queue is empty or cfg.ReplayBudget is
// used up (the rest waits for the next run). Returns the number of players.
func (t *Tenhou) ReplayRanks(ctx context.Context) (int, error) {
	total := 0
	start := time.Now()
	for {
		n, err := t.replayBatch(ctx)
		if err != nil {
			return total, err
		}
		total += n
		if n == replayBatch && t.cfg.ReplayBudget > 0 && time.Since(start) >= t.cfg.ReplayBudget {
			// At least one batch per run, so the backlog always moves.
			t.log.Info("rank replay paused: budget used", "players", total, "budget", t.cfg.ReplayBudget)
			return total, nil
		}
		if n < replayBatch {
			if total > 0 {
				t.log.Info("rank replay done", "players", total)
			}
			return total, nil
		}
	}
}

// QueueReplayAll queues every Tenhou player with a full log for a replay (e.g. after a rules change).
func (t *Tenhou) QueueReplayAll(ctx context.Context) (int64, error) {
	return t.q.QueueRankReplayAll(ctx)
}

func (t *Tenhou) replayBatch(ctx context.Context) (int, error) {
	t.writeMu.Lock() // per batch, so a long archive ingest can interleave
	defer t.writeMu.Unlock()
	tx, err := t.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	qtx := t.q.WithTx(tx)
	ids, err := qtx.ClaimRankReplay(ctx, replayBatch)
	if err != nil || len(ids) == 0 {
		return 0, err
	}
	rows, err := qtx.ListReplayGames(ctx, ids)
	if err != nil {
		return 0, err
	}
	if w := replayWrites(rows); len(w.GameIds) > 0 {
		if err := qtx.WriteReplayResults(ctx, w); err != nil {
			return 0, fmt.Errorf("write replay: %w", err)
		}
	}
	return len(ids), tx.Commit(ctx)
}

// replayWrites groups rows (ordered by player, mode, time) into per-player-per-mode sequences,
// replays each, and returns the update arrays for the rows whose stored results change (normally just the newest
// games): looking up a player's whole history again to compare it in the update cost as much as reading it (D-086).
func replayWrites(rows []db.ListReplayGamesRow) db.WriteReplayResultsParams {
	var w db.WriteReplayResultsParams
	opt := func(p *int) int32 {
		if p == nil {
			return unknownDelta
		}
		return int32(*p)
	}
	for start := 0; start < len(rows); {
		end := start
		for end < len(rows) && rows[end].PlayerID == rows[start].PlayerID && rows[end].Players == rows[start].Players {
			end++
		}
		seq := rows[start:end]
		games := make([]rules.ReplayGame, len(seq))
		for i, r := range seq {
			games[i] = rules.ReplayGame{Players: int(r.Players), Level: r.Lobby, Length: r.Length, Placement: int(r.Placement)}
			if r.RankBefore.Valid {
				a := int(r.RankBefore.Int32)
				games[i].AnchorRank = &a
			}
		}
		steps, err := rules.ReplayTenhou(games)
		if err != nil { // bad data (e.g. unknown rank index): leave this sequence unknown
			steps = make([]rules.ReplayStep, len(seq))
		}
		for i, r := range seq {
			s := steps[i]
			if !replayChanges(r, s) {
				continue
			}
			w.GameIds = append(w.GameIds, r.GameID)
			w.Placements = append(w.Placements, r.Placement)
			w.RankAfter = append(w.RankAfter, opt(s.RankAfter))
			w.PtMin = append(w.PtMin, opt(s.PtMin))
			w.PtMax = append(w.PtMax, opt(s.PtMax))
			ev := ""
			if s.Event != nil {
				ev = string(*s.Event)
			}
			w.Events = append(w.Events, ev)
			w.Deltas = append(w.Deltas, opt(s.Delta))
		}
		start = end
	}
	return w
}

// replayChanges reports whether a game's stored replay results differ from s. An unknown delta never clears a stored
// one (WriteReplayResults keeps it): results and full logs know some deltas the replay can't.
func replayChanges(r db.ListReplayGamesRow, s rules.ReplayStep) bool {
	same := func(valid bool, stored int32, p *int) bool {
		if p == nil {
			return !valid
		}
		return valid && stored == int32(*p)
	}
	var stored, event string // NoEvent is stored as null
	if r.RankEvent != nil {
		stored = *r.RankEvent
	}
	if s.Event != nil {
		event = string(*s.Event)
	}
	return stored != event ||
		!same(r.EstRankAfter.Valid, int32(r.EstRankAfter.Int16), s.RankAfter) ||
		!same(r.EstPtMin.Valid, r.EstPtMin.Int32, s.PtMin) ||
		!same(r.EstPtMax.Valid, r.EstPtMax.Int32, s.PtMax) ||
		(s.Delta != nil && !same(r.RankPtDelta.Valid, r.RankPtDelta.Int32, s.Delta))
}
