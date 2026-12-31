package ingest

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"github.com/jackc/pgx/v5"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/joshk0/anyriichi/worker/internal/dbtest"
	"github.com/joshk0/anyriichi/worker/internal/queue"
	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

// Synthetic data only (public repo; Tenhou forbids redistribution).
const (
	scbBody = "03:07 | 20 | 四鳳南喰赤－ | Alice(+46.7) ボブ(+5.5) Dave(-17.5) Carol(-34.7)\n" +
		"03:10 | 14 | 四般東喰赤－ | Eve(+44.5) NoName(+7.6) Frank(-17.3) Alice(-34.8)\n" +
		"03:11 | 14 | 四若東喰赤－祝５ | X(+1.0) Y(+0.0) Z(-0.5) W(-0.5)\n"
	sccBody = `03:07 | 20 | 四鳳南喰赤－ | <a href="http://tenhou.net/0/?log=2026112603gm-00a9-0000-0123abcd">牌譜</a> | Alice(+46.7) ボブ(+5.5) Dave(-17.5) Carol(-34.7)<br>` + "\n"
	logID   = "2026112603gm-00a9-0000-0123abcd"
	// A daily archive file: one game also in the hourly fixture (same hour, players, pt) and one new.
	archiveBody = "03:07 | 20 | 四鳳南喰赤－ | Alice(+46.7) ボブ(+5.5) Dave(-17.5) Carol(-34.7)\n" +
		"21:42 | 15 | 四般南喰赤－ | Eve(+50.0) Frank(+10.0) Gina(-20.0) Hal(-40.0)\n"
)

func gz(s string) []byte {
	var b bytes.Buffer
	w := gzip.NewWriter(&b)
	_, _ = w.Write([]byte(s))
	_ = w.Close()
	return b.Bytes()
}

type fakeTenhou struct {
	srv         *httptest.Server
	requests    atomic.Int32
	failArchive atomic.Bool // archive daily file answers HTTP 500
}

func newFakeTenhou(t *testing.T) *fakeTenhou {
	mjlog, err := os.ReadFile("../tenhou/testdata/game4p.mjlog")
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeTenhou{}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.requests.Add(1)
		switch {
		case r.URL.Path == "/sc/raw/list.cgi" && r.URL.RawQuery == "old":
			fmt.Fprintf(w, "list([\n{file:'2026/sca20261124.log.gz',size:10},\n{file:'2026/scb20261124.log.gz',size:%d},\n{file:'2026/scb20261101.log.gz',size:5}\n]);", len(gz(archiveBody)))
		case r.URL.Path == "/sc/raw/dat/2026/scb20261124.log.gz":
			if f.failArchive.Load() {
				http.Error(w, "down", http.StatusInternalServerError)
				return
			}
			_, _ = w.Write(gz(archiveBody))
		case r.URL.Path == "/sc/raw/list.cgi":
			fmt.Fprintf(w, "list([\n{file:'sca20261125.log.gz',size:10},\n{file:'scb2026112603.log.gz',size:%d},\n{file:'scc2026112603.html.gz',size:%d}\n]);", len(gz(scbBody)), len(gz(sccBody)))
		case r.URL.Path == "/sc/raw/dat/scb2026112603.log.gz":
			_, _ = w.Write(gz(scbBody))
		case r.URL.Path == "/sc/raw/dat/scc2026112603.html.gz":
			_, _ = w.Write(gz(sccBody))
		case r.URL.Path == "/0/log/" && r.URL.RawQuery == logID:
			_, _ = w.Write(mjlog)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func setup(t *testing.T) (*Tenhou, *fakeTenhou) {
	pool := dbtest.New(t)
	fake := newFakeTenhou(t)
	c := tenhou.NewClient("test")
	c.Base = fake.srv.URL
	c.MinGap = 0
	ing := NewTenhou(pool, c, slog.New(slog.NewTextHandler(io.Discard, nil)), TenhouConfig{
		MinPollInterval: 20 * time.Minute, Backfill: 24 * time.Hour, FetchHououLogs: true,
	})
	ing.now = func() time.Time { return time.Date(2026, 11, 26, 5, 0, 0, 0, tenhou.JST) }
	return ing, fake
}

func TestPollIngestsResultsAndQueuesHououLogs(t *testing.T) {
	ing, fake := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	var games, participants, players int
	_ = ing.pool.QueryRow(ctx, "select count(*) from games").Scan(&games)
	_ = ing.pool.QueryRow(ctx, "select count(*) from game_participants").Scan(&participants)
	_ = ing.pool.QueryRow(ctx, "select count(*) from players").Scan(&players)
	if games != 2 || participants != 8 || players != 6 { // shuugi line skipped; NoName not a player
		t.Errorf("games=%d participants=%d players=%d", games, participants, players)
	}
	var sources []string
	var minute int
	_ = ing.pool.QueryRow(ctx, "select sources, extract(minute from started_at)::int from games g join rulesets r on r.id = g.ruleset_id where r.code = '00a9'").Scan(&sources, &minute)
	if strings.Join(sources, ",") != "scb,scc" || minute != 7 {
		t.Errorf("houou game sources=%v minute=%d", sources, minute)
	}
	var deltas []*int32
	rows, _ := ing.pool.Query(ctx, "select rank_pt_delta from game_participants gp join games g on g.id = gp.game_id join rulesets r on r.id = g.ruleset_id where r.code = '00a9' order by placement")
	for rows.Next() {
		var d *int32
		_ = rows.Scan(&d)
		deltas = append(deltas, d)
	}
	if len(deltas) != 4 || *deltas[0] != 90 || *deltas[1] != 45 || *deltas[2] != 0 || deltas[3] != nil {
		t.Errorf("summary rank deltas = %v", deltas)
	}
	var queued, jobs int
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.tenhou_logs where status = 'queued'").Scan(&queued)
	_ = ing.pool.QueryRow(ctx, "select count(*) from queue.jobs where kind = 'tenhou.log'").Scan(&jobs)
	if queued != 1 || jobs != 1 {
		t.Errorf("queued=%d jobs=%d", queued, jobs)
	}

	// A second poll inside 20 minutes must not touch tenhou.net.
	before := fake.requests.Load()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	if fake.requests.Load() != before {
		t.Error("polled again within MinPollInterval")
	}
	// After the interval, unchanged files are not downloaded again.
	ing.now = func() time.Time { return time.Date(2026, 11, 26, 5, 30, 0, 0, tenhou.JST) }
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	if got := fake.requests.Load() - before; got != 1 {
		t.Errorf("second poll made %d requests, want 1 (index only)", got)
	}
}

func TestFetchLogStoresFullLogAndMergesWithSummary(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	var games int
	_ = ing.pool.QueryRow(ctx, "select count(*) from games").Scan(&games)
	if games != 2 {
		t.Errorf("full log should merge into the summary game; games = %d", games)
	}
	var sources []string
	var full bool
	var minute int
	_ = ing.pool.QueryRow(ctx, "select sources, has_full_log, extract(minute from started_at)::int from games g join rulesets r on r.id = g.ruleset_id where r.code = '00a9'").Scan(&sources, &full, &minute)
	if strings.Join(sources, ",") != "log,scb,scc" || !full || minute != 7 {
		t.Errorf("sources=%v full=%v minute=%d", sources, full, minute)
	}
	type row struct {
		name  string
		seat  int
		score int
		rank  int
		delta *int32
	}
	var got []row
	rows, _ := ing.pool.Query(ctx, `select name, seat, final_score, rank_before, rank_pt_delta from game_participants gp
		join games g on g.id = gp.game_id join rulesets r on r.id = g.ruleset_id where r.code = '00a9' order by placement`)
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.name, &r.seat, &r.score, &r.rank, &r.delta); err != nil {
			t.Fatal(err)
		}
		got = append(got, r)
	}
	if len(got) != 4 || got[0].name != "Alice" || got[0].seat != 0 || got[0].score != 33700 || *got[0].delta != 90 ||
		got[3].name != "Carol" || got[3].rank != 20 || *got[3].delta != 0 || // 天鳳位: no pt
		got[2].name != "Dave" || *got[2].delta != 0 {
		t.Errorf("participants: %+v", got)
	}
	var hands, stats, riichi int
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.hands").Scan(&hands)
	_ = ing.pool.QueryRow(ctx, "select count(*), count(*) filter (where riichi) from private.hand_player_stats where player_id is not null").Scan(&stats, &riichi)
	if hands != 3 || stats != 12 || riichi != 2 {
		t.Errorf("hands=%d stats=%d riichi=%d", hands, stats, riichi)
	}
	// Player stats (#20): Alice won hand 0 by riichi on her first turn, chased by ボブ.
	var ps []struct {
		Players    int            `json:"players"`
		Games      int            `json:"games"`
		FullGames  int            `json:"full_games"`
		Hands      int            `json:"hands"`
		Placements []int          `json:"placements"`
		Hand       map[string]any `json:"hand"`
	}
	var js []byte
	if err := ing.pool.QueryRow(ctx, "select public.tenhou_player_stats(id) from players where display_name = 'Alice'").Scan(&js); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(js, &ps); err != nil || len(ps) != 1 {
		t.Fatalf("stats %s: %v", js, err)
	}
	st := ps[0]
	pair := func(k string) string { b, _ := json.Marshal(st.Hand[k]); return string(b) }
	if st.Players != 4 || st.Games != 2 || st.FullGames != 1 || st.Hands != 3 || st.Placements[0] != 1 ||
		pair("win") != "[1,3]" || pair("riichi_win") != "[1,1]" || pair("chased") != "[1,1]" ||
		pair("first_riichi") != "[1,1]" || pair("avg_win_turn") != "1" || pair("draw") != "[1,3]" {
		t.Errorf("stats: %s", js)
	}
	var filtered string
	if err := ing.pool.QueryRow(ctx, "select public.tenhou_player_stats(id, 'ippan', 'east')::text from players where display_name = 'Alice'").Scan(&filtered); err != nil || !strings.Contains(filtered, `"games": 1,`) || !strings.Contains(filtered, `"hand": null`) {
		t.Errorf("room filter: %q %v", filtered, err)
	}
	var status string
	var raw []byte
	_ = ing.pool.QueryRow(ctx, "select status, raw_gz from private.tenhou_logs where log_id = $1", logID).Scan(&status, &raw)
	if status != "stored" || len(raw) == 0 {
		t.Errorf("status=%s raw=%d bytes", status, len(raw))
	}
	// Re-fetching is idempotent.
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.hands").Scan(&hands)
	if hands != 3 {
		t.Errorf("hands after refetch = %d", hands)
	}
}

func TestFetchLogRejects(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	for id, reason := range map[string]string{
		"2016010100gm-00a9-0000-0123abcd": "before_rule_change",
		"2026112603gm-00a9-0001-0123abcd": "not_ranked",
	} {
		if _, err := ing.QueueLog(ctx, id, "submission"); err != nil {
			t.Fatal(err)
		}
		payload, _ := json.Marshal(fetchPayload{LogID: id})
		if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
		var status, got string
		_ = ing.pool.QueryRow(ctx, "select status, reject_reason from private.tenhou_logs where log_id = $1", id).Scan(&status, &got)
		if status != "rejected" || got != reason {
			t.Errorf("%s: status=%s reason=%s, want rejected/%s", id, status, got, reason)
		}
	}
}

func TestReplayRanksAfterIngest(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	n, err := ing.ReplayRanks(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if n == 0 {
		t.Fatal("no players replayed")
	}
	var left int
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.rank_replay_queue").Scan(&left)
	if left != 0 {
		t.Errorf("queue not drained: %d", left)
	}
	type est struct {
		rank, min, max *int32
		event          *string
	}
	get := func(name string) est {
		var e est
		if err := ing.pool.QueryRow(ctx, `select est_rank_after, est_pt_min, est_pt_max, rank_event from game_participants gp
			join games g on g.id = gp.game_id join rulesets r on r.id = g.ruleset_id where r.code = '00a9' and name = $1`, name).
			Scan(&e.rank, &e.min, &e.max, &e.event); err != nil {
			t.Fatal(err)
		}
		return e
	}
	// Carol is 天鳳位: terminal, known.
	if c := get("Carol"); c.rank == nil || *c.rank != 20 || c.event != nil {
		t.Errorf("Carol: %+v", c)
	}
	// Dave (2級, anchor) 3rd: +0, pt somewhere in [0, 99].
	if d := get("Dave"); d.rank == nil || *d.rank != 8 || *d.min != 0 || *d.max != 99 {
		t.Errorf("Dave: %+v", d)
	}
	// Alice (7段) 1st in 鳳凰南 (+90): may have crossed 2800 → rank after unknown.
	if a := get("Alice"); a.rank != nil || a.event != nil {
		t.Errorf("Alice: %+v", a)
	}
}

func TestSyncArchive(t *testing.T) {
	ing, fake := setup(t)
	ctx := context.Background()
	base := ing.now()
	ing.cfg.ArchiveSince = time.Date(2026, 11, 20, 0, 0, 0, 0, tenhou.JST)
	ing.cfg.MinArchiveInterval = 20 * time.Hour
	if err := ing.Poll(ctx); err != nil { // first slot: the archive is due, so it takes the slot
		t.Fatal(err)
	}
	var games, files, hourly int
	var minute int
	_ = ing.pool.QueryRow(ctx, "select count(*) from games").Scan(&games)
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.tenhou_raw_files where file like '2026/%'").Scan(&files)
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.tenhou_raw_files where file not like '2026/%'").Scan(&hourly)
	_ = ing.pool.QueryRow(ctx, "select extract(minute from g.started_at)::int from games g join game_participants gp on gp.game_id = g.id where gp.name = 'Gina'").Scan(&minute)
	if games != 2 || files != 1 || hourly != 0 || minute != 42 { // 2026/scb20261101 is before ArchiveSince; sca is not ranked
		t.Fatalf("games=%d archive files=%d hourly files=%d minute=%d", games, files, hourly, minute)
	}
	before := fake.requests.Load()
	if err := ing.Poll(ctx); err != nil { // same slot: no index request of either kind
		t.Fatal(err)
	}
	if fake.requests.Load() != before {
		t.Error("second poll within 20 minutes fetched an index")
	}
	// Next slot: the archive is complete, so the regular hourly index is fetched and merges into the same game.
	ing.now = func() time.Time { return base.Add(21 * time.Minute) }
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	_ = ing.pool.QueryRow(ctx, "select count(*) from games").Scan(&games)
	if games != 4 { // + the two other hourly lines (四般東, 四若東) — the 四鳳南 game merged
		t.Errorf("games after poll = %d", games)
	}
}

// A file that fails mid-run must not count as a completed sync. The next slot goes to the regular poll
// (failures alternate instead of starving it); the archive retries after an hour, skipping stored files.
func TestSyncArchiveRetriesAfterFailedFile(t *testing.T) {
	ing, fake := setup(t)
	ctx := context.Background()
	base := ing.now()
	ing.cfg.ArchiveSince = time.Date(2026, 11, 20, 0, 0, 0, 0, tenhou.JST)
	ing.cfg.MinArchiveInterval = 20 * time.Hour
	fake.failArchive.Store(true)
	if err := ing.Poll(ctx); err == nil {
		t.Fatal("want error from failed archive file")
	}
	fake.failArchive.Store(false)
	count := func(like string) (n int) {
		_ = ing.pool.QueryRow(ctx, "select count(*) from private.tenhou_raw_files where file like $1", like).Scan(&n)
		return n
	}
	ing.now = func() time.Time { return base.Add(21 * time.Minute) }
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	if count("2026/%") != 0 || count("scb%") == 0 {
		t.Fatalf("slot after a failed archive should be a regular poll: archive=%d hourly=%d", count("2026/%"), count("scb%"))
	}
	ing.now = func() time.Time { return base.Add(62 * time.Minute) }
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	if count("2026/%") != 1 {
		t.Fatalf("archive files after retry = %d, want 1", count("2026/%"))
	}
}

// A 404 shortly after a game is "not published yet": retried (log stays queued) until the last attempt;
// an old log's 404 fails at once.
func TestFetchLogNotPublishedYet(t *testing.T) {
	ing, _ := setup(t) // now = 2026-11-26 05:00 JST
	ctx := context.Background()
	status := func(id string) (s string) {
		_ = ing.pool.QueryRow(ctx, "select status from private.tenhou_logs where log_id = $1", id).Scan(&s)
		return s
	}
	fetch := func(id string, attempt int) error {
		if _, err := ing.pool.Exec(ctx, "insert into private.tenhou_logs (log_id, source) values ($1, 'submission') on conflict do nothing", id); err != nil {
			t.Fatal(err)
		}
		payload, _ := json.Marshal(fetchPayload{LogID: id})
		return ing.FetchLog(ctx, queue.Job{Payload: payload, Attempt: attempt, MaxAttempts: 5})
	}
	recent := "2026112604gm-0009-0000-0000dead" // started an hour ago; the fake answers 404
	if err := fetch(recent, 1); err == nil || status(recent) != "queued" {
		t.Fatalf("recent 404, attempt 1: err=%v status=%s (want retry, still queued)", err, status(recent))
	}
	if err := fetch(recent, 5); err == nil || status(recent) != "failed" {
		t.Fatalf("recent 404, last attempt: err=%v status=%s (want failed)", err, status(recent))
	}
	old := "2026112001gm-0009-0000-0000beef"
	if err := fetch(old, 1); err == nil || status(old) != "failed" {
		t.Fatalf("old 404: err=%v status=%s (want failed at once)", err, status(old))
	}
}

// D-063: re-ingesting the same results and replaying again must not rewrite unchanged rows.
func TestNoOpRewritesAreSkipped(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	hour := time.Date(2026, 11, 26, 3, 0, 0, 0, tenhou.JST)
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
		t.Fatal(err)
	}
	if _, err := ing.ReplayRanks(ctx); err != nil {
		t.Fatal(err)
	}
	versions := func() string {
		var v string
		if err := ing.pool.QueryRow(ctx, `select
			(select string_agg(xmin::text, ',' order by id) from public.games) || '|' ||
			(select string_agg(xmin::text, ',' order by game_id, placement) from public.game_participants) || '|' ||
			(select string_agg(xmin::text, ',' order by id) from public.players) || '|' ||
			(select string_agg(xmin::text, ',' order by id) from public.rulesets)`).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	before := versions()
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
		t.Fatal(err)
	}
	if _, err := ing.ReplayRanks(ctx); err != nil {
		t.Fatal(err)
	}
	if after := versions(); after != before {
		t.Errorf("unchanged rows were rewritten:\nbefore %s\nafter  %s", before, after)
	}
}

func TestReplayBacklog(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	hour := time.Date(2026, 11, 26, 3, 0, 0, 0, tenhou.JST)
	giveLogs(t, ing, hour)
	// Archive ingest parks its players: nothing is claimable until the run completes.
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, true); err != nil {
		t.Fatal(err)
	}
	var parked int
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.rank_replay_queue where deferred").Scan(&parked)
	if parked == 0 {
		t.Fatal("archive ingest should park its players")
	}
	if n, err := ing.ReplayRanks(ctx); err != nil || n != 0 {
		t.Fatalf("replayed %d parked players (err %v)", n, err)
	}
	// A later archive file doesn't un-park; a live queueing of the same player does.
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, true); err != nil {
		t.Fatal(err)
	}
	if released, err := ing.q.ReleaseDeferredReplays(ctx); err != nil || int(released) != parked {
		t.Fatalf("released %d of %d (err %v)", released, parked, err)
	}
	// Order: watched (claimed/followed) first, then the newest last-game day.
	newUsers(t, ing.pool)
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Frank')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := ing.pool.Exec(ctx, `update players set last_seen_at = now() where platform_key = 'Carol';
		update private.rank_replay_queue q set last_game = p.last_seen_at from players p where p.id = q.player_id`); err != nil {
		t.Fatal(err)
	}
	var first []string
	rows, err := ing.pool.Query(ctx, `select p.platform_key from private.rank_replay_queue q join players p on p.id = q.player_id
		where not q.deferred order by q.watched desc, ((q.last_game at time zone 'Asia/Tokyo')::date) desc nulls last,
		q.co_claimed desc nulls last, q.last_game desc nulls last limit 2`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var n string
		_ = rows.Scan(&n)
		first = append(first, n)
	}
	if len(first) != 2 || first[0] != "Frank" || first[1] != "Carol" {
		t.Errorf("queue order starts %v, want [Frank Carol]", first)
	}
	// Even a used-up budget replays one batch, so the backlog always moves.
	ing.cfg.ReplayBudget = time.Nanosecond
	if n, err := ing.ReplayRanks(ctx); err != nil || n != parked {
		t.Fatalf("replayed %d, want %d (err %v)", n, parked, err)
	}
}

func TestPlayerPageViews(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	hour := time.Date(2026, 11, 26, 3, 0, 0, 0, tenhou.JST)
	giveLogs(t, ing, hour)
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
		t.Fatal(err)
	}
	view := func() {
		t.Helper()
		if _, err := ing.pool.Exec(ctx, `set role anon; select public.record_player_view((select id from players where platform_key = 'Dave')); reset role`); err != nil {
			t.Fatal(err)
		}
	}
	view()
	view()
	var views int
	var watched bool
	_ = ing.pool.QueryRow(ctx, `select v.views, q.watched from private.player_page_views v
		join private.rank_replay_queue q using (player_id) join players p on p.id = v.player_id where p.platform_key = 'Dave'`).Scan(&views, &watched)
	if views != 2 || !watched {
		t.Errorf("views=%d watched=%v, want 2 true", views, watched)
	}
	// Re-queued later (a new game), a recently viewed player stays watched.
	if _, err := ing.pool.Exec(ctx, "delete from private.rank_replay_queue"); err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
		t.Fatal(err)
	}
	_ = ing.pool.QueryRow(ctx, `select q.watched from private.rank_replay_queue q join players p on p.id = q.player_id where p.platform_key = 'Dave'`).Scan(&watched)
	if !watched {
		t.Error("viewed player should be queued as watched")
	}
	// anon can't read the counters.
	if _, err := ing.pool.Exec(ctx, "set role anon; select * from private.player_page_views; reset role"); err == nil {
		t.Error("anon read page views")
	}
	_, _ = ing.pool.Exec(ctx, "reset role")
}

func TestSuggestTenhouPlayers(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	hour := time.Date(2026, 11, 26, 3, 0, 0, 0, tenhou.JST)
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
		t.Fatal(err)
	}
	names := func(q string) string {
		t.Helper()
		var out string
		if err := ing.pool.QueryRow(ctx, `select coalesce(string_agg(name, ','), '') from public.suggest_tenhou_players($1)`, q).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	for q, want := range map[string]string{"al": "Alice", "ALI": "Alice", "ボ": "ボブ", "No": "", "%": "", "zz": "", "": ""} {
		if got := names(q); got != want {
			t.Errorf("suggest(%q) = %q, want %q", q, got, want)
		}
	}
	var games int
	_ = ing.pool.QueryRow(ctx, `select games from public.suggest_tenhou_players('alice')`).Scan(&games)
	if games != 2 {
		t.Errorf("Alice games = %d, want 2", games)
	}
}

// giveLogs ingests scbBody and gives its players per-hand rows, as if each had a full log, so they are replayed (D-086).
func giveLogs(t *testing.T, ing *Tenhou, hour time.Time) {
	t.Helper()
	ctx := context.Background()
	if _, _, _, err := ing.ingestResults(ctx, sourceScb, hour, false, []byte(scbBody), false, false); err != nil {
		t.Fatal(err)
	}
	if _, err := ing.pool.Exec(ctx, `insert into private.hands (game_id, hand_index, round, honba, riichi_sticks, dealer_seat, outcome)
			select id, 0, 0, 0, 0, 0, 'draw' from games;
		insert into private.hand_player_stats (game_id, hand_index, seat, player_id)
			select game_id, 0, placement - 1, player_id from game_participants;
		delete from private.rank_replay_queue`); err != nil {
		t.Fatal(err)
	}
}
