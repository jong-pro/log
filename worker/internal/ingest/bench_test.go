package ingest

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"math/rand"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/joshk0/anyriichi/worker/internal/dbtest"
	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

// TestBenchArchiveIngest times archive-style ingestion on synthetic Tenhou-sized days: the results write
// and the rank replay, separately. Opt-in (BENCH_INGEST=days, BENCH_PLAYERS, BENCH_GAMES); it only runs
// against the local test database. Synthetic data only.
func TestBenchArchiveIngest(t *testing.T) {
	days, _ := strconv.Atoi(os.Getenv("BENCH_INGEST"))
	if days == 0 {
		t.Skip("BENCH_INGEST not set")
	}
	nPlayers := envInt("BENCH_PLAYERS", 80000)
	perDay := envInt("BENCH_GAMES", 31000)
	pool := dbtest.New(t)
	ctx := context.Background()
	th := NewTenhou(pool, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), TenhouConfig{})
	rng := rand.New(rand.NewSource(1))
	zipf := rand.NewZipf(rng, 1.07, 8, uint64(nPlayers-1))
	names := make([]string, nPlayers)
	for i := range names {
		names[i] = fmt.Sprintf("p%06d", i)
	}
	rooms := []string{"四般南喰赤－", "四上南喰赤－", "四特南喰赤－", "四鳳南喰赤－", "四般東喰赤－", "四上東喰赤－", "三般南喰赤－", "三上南喰赤－", "三特南喰赤－", "三鳳南喰赤－"}
	pts4 := []string{"+46.7", "+5.5", "-17.5", "-34.7"}
	pts3 := []string{"+50.0", "-10.0", "-40.0"}
	start := time.Date(2025, 1, 1, 0, 0, 0, 0, tenhou.JST)
	order := envStr("BENCH_ORDER", "forward") // forward: oldest first; reverse: newest first (backfilling into the past)
	t.Logf("players=%d games/day=%d order=%s", nPlayers, perDay, order)
	t.Logf("%4s %9s %9s %8s %9s %11s", "day", "write_s", "games/s", "queued", "replay_s", "replay_rows")
	for d := 0; d < days; d++ {
		day := start.AddDate(0, 0, d)
		if order == "reverse" {
			day = start.AddDate(0, 0, days-1-d)
		}
		var b strings.Builder
		for g := 0; g < perDay; g++ {
			room := rooms[rng.Intn(len(rooms))]
			n, pts := 4, pts4
			if strings.HasPrefix(room, "三") {
				n, pts = 3, pts3
			}
			seen := map[uint64]bool{}
			var ps []string
			for len(ps) < n {
				i := zipf.Uint64()
				if seen[i] {
					continue
				}
				seen[i] = true
				ps = append(ps, names[i]+"("+pts[len(ps)]+")")
			}
			min := g * 1440 / perDay
			fmt.Fprintf(&b, "%02d:%02d | 20 | %s | %s\n", min/60, min%60, room, strings.Join(ps, " "))
		}
		t0 := time.Now()
		got, skipped, _, err := th.ingestResults(ctx, sourceScb, day, false, []byte(b.String()), false, os.Getenv("BENCH_DEFER") != "")
		if err != nil || skipped > 0 || got != perDay {
			t.Fatalf("day %d: got=%d skipped=%d err=%v", d, got, skipped, err)
		}
		write := time.Since(t0)
		var queued int
		_ = pool.QueryRow(ctx, "select count(*) from private.rank_replay_queue").Scan(&queued)
		var rows int64
		_ = pool.QueryRow(ctx, "select coalesce(sum(n), 0) from (select count(*) n from game_participants gp join private.rank_replay_queue q using (player_id) group by player_id) x").Scan(&rows)
		t1 := time.Now()
		if _, err := th.ReplayRanks(ctx); err != nil {
			t.Fatal(err)
		}
		replay := time.Since(t1)
		t.Logf("%4d %9.1f %9.0f %8d %9.1f %11d", d+1, write.Seconds(), float64(perDay)/write.Seconds(), queued, replay.Seconds(), rows)
	}
	if os.Getenv("BENCH_DEFER") != "" {
		var rows int64
		_ = pool.QueryRow(ctx, "select count(*) from private.rank_replay_queue").Scan(&rows)
		t0 := time.Now()
		released, err := th.q.ReleaseDeferredReplays(ctx)
		if err != nil {
			t.Fatal(err)
		}
		n, err := th.ReplayRanks(ctx)
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("deferred: released %d, replayed %d players once in %.1fs", released, n, time.Since(t0).Seconds())
	}
	var size string
	_ = pool.QueryRow(ctx, "select pg_size_pretty(pg_database_size(current_database()))").Scan(&size)
	t.Logf("database size: %s", size)
}

func envInt(k string, def int) int {
	if v, err := strconv.Atoi(os.Getenv(k)); err == nil && v > 0 {
		return v
	}
	return def
}

func envStr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
