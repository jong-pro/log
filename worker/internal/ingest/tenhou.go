// Package ingest turns platform data into rows: Tenhou public results (sc/raw) and full logs.
// Design: docs/design/worker/tenhou-ingest.md.
package ingest

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/joshk0/anyriichi/worker/internal/db"
	"github.com/joshk0/anyriichi/worker/internal/logref"
	"github.com/joshk0/anyriichi/worker/internal/queue"
	"github.com/joshk0/anyriichi/worker/internal/rules"
	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

// JobFetchTenhouLog is the queue kind for fetching one Tenhou full log. Payload: {"log_id": "…"}.
const JobFetchTenhouLog = "tenhou.log"

const (
	stateLastPoll    = "tenhou.raw.last_poll"
	stateLastArchive = "tenhou.raw.last_archive_sync"    // last COMPLETE archive run
	stateArchiveTry  = "tenhou.raw.last_archive_attempt" // last archive index fetch, complete or not
	archiveRetryGap  = time.Hour                         // after a failed run, alternate with regular polls
	unknownDelta     = -99999                            // null marker for rank deltas (see migration)
	sourceScc        = "scc"
	sourceScb        = "scb"
	anyDanForDelta   = 10 // non-last placement points don't depend on rank
	tenhouiRank      = 20 // 天鳳位 (rules/tenhou.json)
)

type TenhouConfig struct {
	// MinPollInterval is the minimum time between index polls, persisted across restarts.
	// Tenhou requires ≥ 20 minutes.
	MinPollInterval time.Duration
	// Backfill limits which hourly files are ingested: only those starting within this window.
	Backfill time.Duration
	// FetchHououLogs queues full logs for every 鳳凰 game seen in scc files.
	FetchHououLogs bool
	// ArchiveSince enables the daily archive catch-up (list.cgi?old): daily scb/scc files from this
	// JST day on are ingested once and re-ingested if they grow. Zero disables it.
	ArchiveSince time.Time
	// MinArchiveInterval is the minimum time between complete archive runs, persisted across restarts.
	MinArchiveInterval time.Duration
	// ReplayBudget caps one ReplayRanks run (the rest stays queued for the next run, D-070). Zero: no cap.
	ReplayBudget time.Duration
}

type Tenhou struct {
	pool   *pgxpool.Pool
	q      *db.Queries
	client *tenhou.Client
	log    *slog.Logger
	cfg    TenhouConfig
	now    func() time.Time

	// writeMu serialises transactions that write game_participants and the rank replay queue
	// (results files, full logs, rank replay): run concurrently they lock rows in opposite orders
	// and deadlock in Postgres. Full logs take it with priority so a submission never waits behind
	// a backlog of results files and replay batches.
	writeMu *prioLock
}

func NewTenhou(pool *pgxpool.Pool, client *tenhou.Client, log *slog.Logger, cfg TenhouConfig) *Tenhou {
	return &Tenhou{pool: pool, q: db.New(pool), client: client, log: log.With("component", "tenhou"), cfg: cfg, now: time.Now, writeMu: newPrioLock()}
}

type pollState struct {
	At time.Time `json:"at"`
}

// Poll fetches the sc/raw index and ingests new or grown hourly scb/scc files, oldest first.
// It enforces the minimum poll interval itself, so restarts can't poll too often.
func (t *Tenhou) Poll(ctx context.Context) error {
	if raw, err := t.q.GetWorkerState(ctx, stateLastPoll); err == nil {
		var st pollState
		if json.Unmarshal(raw, &st) == nil {
			if since := t.now().Sub(st.At); since < t.cfg.MinPollInterval {
				t.log.Info("tenhou poll skipped: too soon", "since_last", since.Round(time.Second))
				return nil
			}
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("read poll state: %w", err)
	}
	// Record the attempt before fetching so failures also count toward the interval.
	st, _ := json.Marshal(pollState{At: t.now()})
	if err := t.q.SetWorkerState(ctx, db.SetWorkerStateParams{Key: stateLastPoll, Value: st}); err != nil {
		return fmt.Errorf("write poll state: %w", err)
	}

	// Both indexes (list.cgi and list.cgi?old) share this one 20-minute slot, so Tenhou never sees
	// more than one index request per 20 minutes: when the archive catch-up is due it takes the slot.
	if due, err := t.archiveDue(ctx); err != nil {
		return err
	} else if due {
		return t.syncArchive(ctx)
	}

	files, err := t.client.Index(ctx)
	if err != nil {
		return fmt.Errorf("tenhou index: %w", err)
	}
	cutoff := t.now().Add(-t.cfg.Backfill)
	var candidates []tenhou.RawFile
	var names []string
	for _, f := range files {
		if _, hour, ok := tenhou.RankedHourly(f.Name); ok && !hour.Before(cutoff) {
			candidates = append(candidates, f)
			names = append(names, f.Name)
		}
	}
	known, err := t.q.GetRawFileSizes(ctx, names)
	if err != nil {
		return fmt.Errorf("raw file sizes: %w", err)
	}
	stored := make(map[string]int64, len(known))
	for _, k := range known {
		stored[k.File] = k.Size
	}
	var changed []tenhou.RawFile
	for _, f := range candidates {
		if f.Size > stored[f.Name] {
			changed = append(changed, f)
		}
	}
	tenhou.SortFiles(changed)
	t.log.Info("tenhou poll", "index", len(files), "in_window", len(candidates), "changed", len(changed))

	for _, f := range changed {
		if err := t.ingestFile(ctx, f); err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			var he *tenhou.HTTPError
			if errors.As(err, &he) && he.Status == http.StatusNotFound {
				t.log.Warn("tenhou raw file vanished", "file", f.Name)
				continue
			}
			return fmt.Errorf("ingest %s: %w", f.Name, err)
		}
	}
	return nil
}

// archiveDue reports whether the daily archive catch-up should take this poll slot: enabled, no complete
// run within cfg.MinArchiveInterval, and no attempt within archiveRetryGap (so a failing archive
// alternates with regular polls instead of starving them).
func (t *Tenhou) archiveDue(ctx context.Context) (bool, error) {
	if t.cfg.ArchiveSince.IsZero() {
		return false, nil
	}
	for _, k := range []struct {
		key string
		gap time.Duration
	}{{stateLastArchive, t.cfg.MinArchiveInterval}, {stateArchiveTry, archiveRetryGap}} {
		raw, err := t.q.GetWorkerState(ctx, k.key)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return false, fmt.Errorf("read %s: %w", k.key, err)
		}
		var st pollState
		if json.Unmarshal(raw, &st) == nil && t.now().Sub(st.At) < k.gap {
			return false, nil
		}
	}
	return true, nil
}

// syncArchive is the daily catch-up, run in a poll slot (see Poll): it fetches the archive index
// (list.cgi?old) and ingests daily scb/scc files from cfg.ArchiveSince on that are new or have grown,
// oldest first. Games already ingested from hourly files are merged (same match key), and summary lines
// give log-only games their start minute (D-056). Full logs are not queued from the archive. Only a
// complete run counts toward cfg.MinArchiveInterval; an interrupted one resumes, skipping stored files.
func (t *Tenhou) syncArchive(ctx context.Context) error {
	try, _ := json.Marshal(pollState{At: t.now()})
	if err := t.q.SetWorkerState(ctx, db.SetWorkerStateParams{Key: stateArchiveTry, Value: try}); err != nil {
		return fmt.Errorf("write archive attempt: %w", err)
	}
	files, err := t.client.ArchiveIndex(ctx)
	if err != nil {
		return fmt.Errorf("tenhou archive index: %w", err)
	}
	since := time.Date(t.cfg.ArchiveSince.Year(), t.cfg.ArchiveSince.Month(), t.cfg.ArchiveSince.Day(), 0, 0, 0, 0, tenhou.JST)
	var candidates []tenhou.RawFile
	var names []string
	for _, f := range files {
		if _, day, ok := tenhou.RankedDaily(f.Name); ok && !day.Before(since) {
			candidates = append(candidates, f)
			names = append(names, f.Name)
		}
	}
	known, err := t.q.GetRawFileSizes(ctx, names)
	if err != nil {
		return fmt.Errorf("raw file sizes: %w", err)
	}
	stored := make(map[string]int64, len(known))
	for _, k := range known {
		stored[k.File] = k.Size
	}
	var changed []tenhou.RawFile
	for _, f := range candidates {
		if f.Size > stored[f.Name] {
			changed = append(changed, f)
		}
	}
	sort.Slice(changed, func(i, j int) bool { return changed[i].Name < changed[j].Name }) // year/kind+day: oldest first per kind
	t.log.Info("tenhou archive sync", "index", len(files), "in_window", len(candidates), "changed", len(changed))
	for _, f := range changed {
		kind, day, _ := tenhou.RankedDaily(f.Name)
		body, err := t.client.RawFile(ctx, f.Name)
		if err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			var he *tenhou.HTTPError
			if errors.As(err, &he) && he.Status == http.StatusNotFound {
				t.log.Warn("tenhou archive file missing", "file", f.Name)
				continue
			}
			return fmt.Errorf("archive %s: %w", f.Name, err)
		}
		n, skipped, _, err := t.ingestResults(ctx, kind, day, strings.HasSuffix(f.Name, ".html.gz"), body, false, true)
		if err != nil {
			return fmt.Errorf("archive %s: %w", f.Name, err)
		}
		if err := t.q.UpsertRawFile(ctx, db.UpsertRawFileParams{File: f.Name, Size: f.Size, Lines: int32(n)}); err != nil {
			return err
		}
		t.log.Info("tenhou archive file ingested", "file", f.Name, "games", n, "skipped", skipped)
	}
	// The run is complete: replay each player it touched once, from the backlog (D-070).
	released, err := t.q.ReleaseDeferredReplays(ctx)
	if err != nil {
		return fmt.Errorf("release deferred replays: %w", err)
	}
	t.log.Info("tenhou archive sync complete", "replays_released", released)
	st, _ := json.Marshal(pollState{At: t.now()})
	if err := t.q.SetWorkerState(ctx, db.SetWorkerStateParams{Key: stateLastArchive, Value: st}); err != nil {
		return fmt.Errorf("write archive state: %w", err)
	}
	return nil
}

func (t *Tenhou) ingestFile(ctx context.Context, f tenhou.RawFile) error {
	kind, hour, _ := tenhou.RankedHourly(f.Name)
	body, err := t.client.RawFile(ctx, f.Name)
	if err != nil {
		return err
	}
	n, skipped, queued, err := t.IngestResults(ctx, kind, hour, strings.HasSuffix(f.Name, ".html.gz"), body)
	if err != nil {
		return err
	}
	if err := t.q.UpsertRawFile(ctx, db.UpsertRawFileParams{File: f.Name, Size: f.Size, Lines: int32(n)}); err != nil {
		return err
	}
	t.log.Info("tenhou raw file ingested", "file", f.Name, "games", n, "skipped", skipped, "logs_queued", queued)
	return nil
}

// IngestResults upserts every game in one scb/scc file body (one transaction, one round trip per
// batch). It returns games ingested, lines skipped and full logs newly queued.
func (t *Tenhou) IngestResults(ctx context.Context, kind string, hour time.Time, htmlFile bool, body []byte) (n, skipped, queued int, err error) {
	return t.ingestResults(ctx, kind, hour, htmlFile, body, t.cfg.FetchHououLogs, false)
}

// summaryBatch caps statements per round trip (daily archive files hold ~30k games).
const summaryBatch = 2000

// deferReplay (archive ingest): park the touched players' rank replay until the archive run completes, so a
// long backfill replays each player once instead of after every daily file (D-070).
func (t *Tenhou) ingestResults(ctx context.Context, kind string, hour time.Time, htmlFile bool, body []byte, queueLogs, deferReplay bool) (n, skipped, queued int, err error) {
	var params []db.UpsertTenhouSummaryParams
	var logIDs []string
	sc := bufio.NewScanner(bytes.NewReader(body))
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		res, perr := tenhou.ParseLine(line, hour, htmlFile)
		if perr != nil {
			skipped++
			t.log.Debug("tenhou line skipped", "err", perr)
			continue
		}
		params = append(params, summaryParams(res, kind))
		if res.LogID != "" && kind == sourceScc {
			logIDs = append(logIDs, res.LogID)
		}
	}
	if err := sc.Err(); err != nil {
		return 0, skipped, 0, err
	}

	t.writeMu.Lock()
	defer t.writeMu.Unlock()
	for attempt := 1; ; attempt++ {
		queued, err = t.writeResults(ctx, params, logIDs, queueLogs, deferReplay)
		if err == nil || attempt == 3 || !retryable(err) {
			break
		}
		t.log.Warn("tenhou results write retried", "attempt", attempt, "err", err)
		select {
		case <-ctx.Done():
			return 0, skipped, 0, ctx.Err()
		case <-time.After(time.Duration(attempt) * 2 * time.Second):
		}
	}
	if err != nil {
		return 0, skipped, 0, err
	}
	return len(params), skipped, queued, nil
}

// retryable reports a transaction failure that succeeds when retried (deadlock, serialization).
func retryable(err error) bool {
	var pe *pgconn.PgError
	return errors.As(err, &pe) && (pe.Code == "40P01" || pe.Code == "40001")
}

// writeResults upserts parsed result lines (and optionally queues their logs) in one transaction.
func (t *Tenhou) writeResults(ctx context.Context, params []db.UpsertTenhouSummaryParams, logIDs []string, queueLogs, deferReplay bool) (queued int, err error) {
	tx, err := t.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	qtx := t.q.WithTx(tx)
	var batchErr error
	gameIDs := make([]int64, 0, len(params))
	for start := 0; start < len(params) && batchErr == nil; start += summaryBatch {
		chunk := params[start:min(start+summaryBatch, len(params))]
		br := qtx.UpsertTenhouSummary(ctx, chunk)
		br.QueryRow(func(i int, id int64, err error) {
			if err != nil && batchErr == nil {
				batchErr = fmt.Errorf("line %d: %w", start+i, err)
			}
			gameIDs = append(gameIDs, id)
		})
		if err := br.Close(); err != nil && batchErr == nil {
			batchErr = err
		}
	}
	if batchErr != nil {
		return 0, batchErr
	}
	if err := qtx.QueueRankReplayForGames(ctx, db.QueueRankReplayForGamesParams{GameIds: gameIDs, Deferred: deferReplay}); err != nil {
		return 0, err
	}
	if queueLogs {
		for _, id := range logIDs {
			ok, err := qtx.QueueTenhouLog(ctx, db.QueueTenhouLogParams{LogID: id, Source: sourceScc, Priority: -1})
			if err != nil {
				return 0, fmt.Errorf("queue %s: %w", id, err)
			}
			if ok {
				queued++
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return queued, nil
}

func summaryParams(r tenhou.Result, source string) db.UpsertTenhouSummaryParams {
	p := db.UpsertTenhouSummaryParams{
		MatchKey:  tenhou.MatchKey(r.StartedAt.Truncate(time.Hour), r.Rule.Code, r.Players),
		StartedAt: r.StartedAt,
		Duration:  int16(r.DurationMin),
		Source:    source,
		Code:      r.Rule.Code,
		Players:   int16(r.Rule.Players),
		Length:    r.Rule.Length,
		Lobby:     r.Rule.Lobby,
		Aka:       r.Rule.Aka,
		Kuitan:    r.Rule.Kuitan,
		Speed:     r.Rule.Speed,
	}
	for i, pl := range r.Players {
		p.Names = append(p.Names, pl.Name)
		p.PtTenths = append(p.PtTenths, int32(pl.PtTenths))
		delta := int32(unknownDelta)
		if i+1 < r.Rule.Players { // last place depends on the (unknown) rank
			if d, err := rules.TenhouRankDelta(anyDanForDelta, rules.TenhouGame{Players: r.Rule.Players, Level: r.Rule.Lobby, Length: r.Rule.Length, Placement: i + 1}); err == nil {
				delta = int32(d)
			}
		}
		p.RankDeltas = append(p.RankDeltas, delta)
	}
	return p
}

type fetchPayload struct {
	LogID string `json:"log_id"`
}

// QueueLog registers a log id for fetching (e.g. a user submission). Returns false if already known.
func (t *Tenhou) QueueLog(ctx context.Context, logID, source string) (bool, error) {
	return t.q.QueueTenhouLog(ctx, db.QueueTenhouLogParams{LogID: logID, Source: source})
}

// FetchLog is the queue handler for JobFetchTenhouLog.
func (t *Tenhou) FetchLog(ctx context.Context, job queue.Job) error {
	var p fetchPayload
	if err := json.Unmarshal(job.Payload, &p); err != nil || p.LogID == "" {
		return queue.Permanent(fmt.Errorf("bad payload %s", job.Payload))
	}
	log := t.log.With("log_id", p.LogID)

	ref := logref.Parse(p.LogID)
	switch {
	case ref == nil || ref.Platform != "tenhou" || ref.ID != p.LogID:
		return t.reject(ctx, p.LogID, "invalid_log_id")
	case !ref.Ranked:
		return t.reject(ctx, p.LogID, "not_ranked")
	case ref.Rule != nil && ref.Rule.Shuugi:
		return t.reject(ctx, p.LogID, "not_ranked")
	case !rules.TenhouLogSupported(p.LogID):
		return t.reject(ctx, p.LogID, "before_rule_change") // D-046
	}

	body, err := t.client.Log(ctx, p.LogID)
	if err != nil {
		var he *tenhou.HTTPError
		if errors.As(err, &he) && he.Status == http.StatusNotFound {
			// Tenhou publishes a log a little after the game ends; the extension submits within seconds.
			if delay, ok := t.notPublishedYet(p.LogID, job); ok {
				return queue.RetryAfter(err, delay)
			}
			return t.fail(ctx, p.LogID, "not_found", queue.Permanent(err))
		}
		return err // transient: retry with backoff
	}
	l, err := tenhou.ParseMjlogBytes(body)
	if err != nil {
		return t.fail(ctx, p.LogID, "parse_error", queue.Permanent(err))
	}
	if l.Lobby != 0 {
		return t.reject(ctx, p.LogID, "not_ranked")
	}
	if l.RuleCode != ref.RuleCode {
		return t.fail(ctx, p.LogID, "rule_mismatch", queue.Permanent(fmt.Errorf("log id rule %s, GO type %s", ref.RuleCode, l.RuleCode)))
	}
	gameID, err := t.storeLog(ctx, p.LogID, l, body)
	if err != nil {
		return err
	}
	log.Info("tenhou log stored", "game_id", gameID, "hands", len(l.Hands))
	return nil
}

func (t *Tenhou) storeLog(ctx context.Context, logID string, l *tenhou.Log, raw []byte) (int64, error) {
	rule, err := tenhou.DecodeRuleCode(l.RuleCode)
	if err != nil {
		return 0, queue.Permanent(err)
	}
	hour, err := time.ParseInLocation("2006010215", logID[:10], tenhou.JST)
	if err != nil {
		return 0, queue.Permanent(err)
	}
	p := db.UpsertTenhouFullLogParams{
		MatchKey: tenhou.MatchKey(hour, rule.Code, l.ByPlacement()), StartedAt: hour,
		Code: rule.Code, Players: int16(rule.Players), Length: rule.Length, Lobby: rule.Lobby,
		Aka: rule.Aka, Kuitan: rule.Kuitan, Speed: rule.Speed,
	}
	bySeat := make([]int, l.Players) // placement → seat
	for s, seat := range l.Seats {
		bySeat[seat.Placement-1] = s
	}
	for place, s := range bySeat {
		seat := l.Seats[s]
		p.Names = append(p.Names, seat.Name)
		p.PtTenths = append(p.PtTenths, int32(seat.PtTenths))
		p.Seats = append(p.Seats, int32(s))
		p.Scores = append(p.Scores, int32(seat.FinalScore))
		p.Dans = append(p.Dans, int32(seat.Dan))
		p.Rates = append(p.Rates, seat.Rate)
		delta := int32(unknownDelta)
		if d, err := rules.TenhouRankDelta(seat.Dan, rules.TenhouGame{Players: rule.Players, Level: rule.Lobby, Length: rule.Length, Placement: place + 1}); err == nil {
			delta = int32(d)
		}
		if seat.Dan == tenhouiRank { // 天鳳位: no pt changes
			delta = 0
		}
		p.RankDeltas = append(p.RankDeltas, delta)
	}

	var gz bytes.Buffer
	zw := gzip.NewWriter(&gz)
	_, _ = zw.Write(raw)
	_ = zw.Close()

	t.writeMu.LockHigh()
	defer t.writeMu.Unlock()
	tx, err := t.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	qtx := t.q.WithTx(tx)
	gameID, err := qtx.UpsertTenhouFullLog(ctx, p)
	if err != nil {
		return 0, fmt.Errorf("upsert game: %w", err)
	}
	if err := qtx.QueueRankReplayForGames(ctx, db.QueueRankReplayForGamesParams{GameIds: []int64{gameID}}); err != nil {
		return 0, err
	}
	if err := qtx.DeleteHands(ctx, gameID); err != nil {
		return 0, err
	}
	// Two batched round trips (hands, then per-player rows that reference them) instead of one per row.
	var hands []db.InsertHandParams
	var players []db.InsertHandPlayerStatsParams
	for hi, h := range l.Hands {
		hands = append(hands, db.InsertHandParams{GameID: gameID, HandIndex: int16(hi), Round: int16(h.Round),
			Honba: int16(h.Honba), RiichiSticks: int16(h.RiichiSticks), DealerSeat: int16(h.Dealer), Outcome: h.Outcome})
		for s, hp := range h.Players {
			players = append(players, handPlayerParams(gameID, hi, s, hp))
		}
	}
	var batchErr error
	collect := func(what string) func(int, error) {
		return func(i int, err error) {
			if err != nil && batchErr == nil {
				batchErr = fmt.Errorf("%s %d: %w", what, i, err)
			}
		}
	}
	qtx.InsertHand(ctx, hands).Exec(collect("hand"))
	if batchErr != nil {
		return 0, batchErr
	}
	qtx.InsertHandPlayerStats(ctx, players).Exec(collect("hand player row"))
	if batchErr != nil {
		return 0, batchErr
	}
	if err := qtx.SetBigHands(ctx, bigHandParams(gameID, l)); err != nil {
		return 0, fmt.Errorf("big hands: %w", err)
	}
	if err := qtx.MarkTenhouLog(ctx, db.MarkTenhouLogParams{LogID: logID, Status: "stored", RawGz: gz.Bytes(),
		GameID: pgtype.Int8{Int64: gameID, Valid: true}}); err != nil {
		return 0, err
	}
	if err := qtx.VerifyClaimsByLogCount(ctx); err != nil {
		return 0, fmt.Errorf("log-count verification: %w", err)
	}
	return gameID, tx.Commit(ctx)
}

func handPlayerParams(gameID int64, hand, seat int, hp tenhou.HandPlayer) db.InsertHandPlayerStatsParams {
	p := db.InsertHandPlayerStatsParams{
		GameID: gameID, HandIndex: int16(hand), Seat: int16(seat),
		Won: hp.Won, DealtIn: hp.DealtIn, Riichi: hp.Riichi, Called: hp.Called,
		Yaku: []int16{}, ScoreDelta: int32(hp.ScoreDelta),
	}
	if hp.WonBy != "" {
		w := hp.WonBy
		p.WonBy = &w
	}
	if hp.TenpaiAtDraw != nil {
		p.TenpaiAtDraw = pgtype.Bool{Bool: *hp.TenpaiAtDraw, Valid: true}
	}
	if hp.Won {
		p.Han = pgtype.Int2{Int16: int16(hp.Han), Valid: true}
		p.Fu = pgtype.Int2{Int16: int16(hp.Fu), Valid: true}
		p.WinValue = pgtype.Int4{Int32: int32(hp.WinValue), Valid: true}
		for _, y := range hp.Yaku {
			p.Yaku = append(p.Yaku, int16(y))
		}
	}
	if hp.Riichi {
		p.RiichiTurn = pgtype.Int2{Int16: int16(hp.RiichiTurn), Valid: true}
		p.RiichiChasing = pgtype.Bool{Bool: hp.RiichiChasing, Valid: true}
		p.RiichiChased = pgtype.Bool{Bool: hp.RiichiChased, Valid: true}
	}
	if hp.Won {
		p.WinTurn = pgtype.Int2{Int16: int16(hp.WinTurn), Valid: true}
	}
	if hp.DealtIn {
		p.DealInValue = pgtype.Int4{Int32: int32(hp.DealInValue), Valid: true}
	}
	return p
}

func (t *Tenhou) reject(ctx context.Context, logID, reason string) error {
	t.log.Info("tenhou log rejected", "log_id", logID, "reason", reason)
	return t.q.MarkTenhouLog(context.WithoutCancel(ctx), db.MarkTenhouLogParams{LogID: logID, Status: "rejected", RejectReason: &reason})
}

// notPublishedYet: a 404 for a game that started within publishWindow is retried after a growing delay
// (2, 5, 10, 20 min) while attempts remain; older logs, or the last attempt, fail as not_found.
func (t *Tenhou) notPublishedYet(logID string, job queue.Job) (time.Duration, bool) {
	started, err := time.ParseInLocation("2006010215", logID[:10], tenhou.JST)
	if err != nil || t.now().Sub(started) > publishWindow || job.MaxAttempts > 0 && job.Attempt >= job.MaxAttempts {
		return 0, false
	}
	delays := []time.Duration{2 * time.Minute, 5 * time.Minute, 10 * time.Minute, 20 * time.Minute}
	return delays[min(max(job.Attempt, 1), len(delays))-1], true
}

const publishWindow = 3 * time.Hour

func (t *Tenhou) fail(ctx context.Context, logID, reason string, err error) error {
	if merr := t.q.MarkTenhouLog(context.WithoutCancel(ctx), db.MarkTenhouLogParams{LogID: logID, Status: "failed", RejectReason: &reason}); merr != nil {
		return merr
	}
	return err
}

// Reparse re-derives games and per-hand rows from stored raw logs (no network), e.g. after a
// parser change, in log id order starting after `after` ("" = all). Returns the number reparsed.
func (t *Tenhou) Reparse(ctx context.Context, after string) (int, error) {
	n := 0
	for {
		logs, err := t.q.ListStoredTenhouLogs(ctx, after)
		if err != nil {
			return n, err
		}
		if len(logs) == 0 {
			return n, nil
		}
		for _, l := range logs {
			zr, err := gzip.NewReader(bytes.NewReader(l.RawGz))
			if err != nil {
				return n, fmt.Errorf("%s: %w", l.LogID, err)
			}
			raw, err := io.ReadAll(zr)
			if err != nil {
				return n, fmt.Errorf("%s: %w", l.LogID, err)
			}
			parsed, err := tenhou.ParseMjlogBytes(raw)
			if err != nil {
				return n, fmt.Errorf("%s: %w", l.LogID, err)
			}
			if _, err := t.storeLog(ctx, l.LogID, parsed, raw); err != nil {
				return n, fmt.Errorf("%s (resume with: worker reparse %s): %w", l.LogID, after, err)
			}
			after = l.LogID
			n++
		}
	}
}
