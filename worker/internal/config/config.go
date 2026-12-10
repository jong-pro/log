// Package config loads worker configuration from environment variables.
package config

import (
	"fmt"
	"log/slog"
	"os"
	"time"
)

// TenhouMinPollInterval is the hard minimum imposed by Tenhou's raw-data usage rules.
// See docs/design/worker/tenhou-ingest.md#compliance.
const TenhouMinPollInterval = 20 * time.Minute

// tenhouPollSlack keeps the schedule just above the minimum: the poll records its time a few ms after each tick,
// so a schedule of exactly 20 minutes made the minimum-interval guard skip about every other slot.
const tenhouPollSlack = 15 * time.Second

type Config struct {
	// DatabaseURL is the Postgres connection string (Supabase pooler, session mode). Optional until M1.
	DatabaseURL string
	// HTTPAddr serves /healthz.
	HTTPAddr string
	LogLevel slog.Level
	// TenhouPollInterval is clamped to TenhouMinPollInterval plus a little slack.
	TenhouPollInterval time.Duration
	// UserAgent sent to external sites. Generic on purpose: no personal contact details.
	UserAgent string
	// TenhouBackfill limits ingestion to hourly result files from this far back (index covers 7 days).
	TenhouBackfill time.Duration
	// TenhouFetchHououLogs queues full logs for every 鳳凰 game listed in scc files.
	TenhouFetchHououLogs bool
	// TenhouArchiveSince (TENHOU_ARCHIVE_SINCE, YYYY-MM-DD JST) enables the daily archive catch-up from
	// that day on (list.cgi?old, ~1 year of daily files). Unset = off.
	TenhouArchiveSince time.Time
	// TenhouReplayBudget (TENHOU_REPLAY_BUDGET) caps each minute's rank replay run; the rest stays in the
	// prioritised backlog (D-070). Default 10s.
	TenhouReplayBudget time.Duration
}

func Load() (Config, error) {
	c := Config{
		DatabaseURL:          os.Getenv("DATABASE_URL"),
		HTTPAddr:             envOr("HTTP_ADDR", ":8080"),
		TenhouPollInterval:   TenhouMinPollInterval + tenhouPollSlack,
		UserAgent:            envOr("USER_AGENT", "jong.pro-worker/0.1 (+https://log.jong.pro)"),
		TenhouBackfill:       48 * time.Hour,
		TenhouFetchHououLogs: os.Getenv("TENHOU_FETCH_HOUOU_LOGS") != "false",
		TenhouReplayBudget:   10 * time.Second,
	}
	if v := os.Getenv("TENHOU_REPLAY_BUDGET"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil {
			return c, fmt.Errorf("TENHOU_REPLAY_BUDGET: %w", err)
		}
		c.TenhouReplayBudget = d
	}
	if v := os.Getenv("TENHOU_BACKFILL"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil {
			return c, fmt.Errorf("TENHOU_BACKFILL: %w", err)
		}
		c.TenhouBackfill = d
	}
	if v := os.Getenv("TENHOU_ARCHIVE_SINCE"); v != "" {
		d, err := time.Parse("2006-01-02", v)
		if err != nil {
			return c, fmt.Errorf("TENHOU_ARCHIVE_SINCE: %w", err)
		}
		c.TenhouArchiveSince = d
	}
	if err := c.LogLevel.UnmarshalText([]byte(envOr("LOG_LEVEL", "info"))); err != nil {
		return c, fmt.Errorf("LOG_LEVEL: %w", err)
	}
	if v := os.Getenv("TENHOU_POLL_INTERVAL"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil {
			return c, fmt.Errorf("TENHOU_POLL_INTERVAL: %w", err)
		}
		c.TenhouPollInterval = d
	}
	if c.TenhouPollInterval < TenhouMinPollInterval+tenhouPollSlack {
		c.TenhouPollInterval = TenhouMinPollInterval + tenhouPollSlack
	}
	return c, nil
}

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
