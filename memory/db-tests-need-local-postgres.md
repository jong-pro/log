---
name: db-tests-need-local-postgres
description: Worker DB tests silently SKIP unless TEST_DATABASE_URL is set; use the local Homebrew Postgres 17 on port 5433
metadata:
  type: project
---
`go test ./...` in `worker/` reports `ok` even when every database-backed test was skipped: `dbtest.New` calls
`t.Skip` without `TEST_DATABASE_URL`. On 2026-12-02 a new feature (D-068) looked tested but wasn't, and the test
stub was also missing Supabase's `GRANT USAGE ON SCHEMA auth`.

**Why:** a green run without the DB proves nothing for SQL/RLS changes.

**How to apply:** before claiming worker tests pass, start the local server
(`pg_ctl -D /opt/homebrew/var/postgresql@17 -l <scratch>/pg.log -o "-p 5433" start`) and run
`TEST_DATABASE_URL="postgres://joshk@localhost:5433/postgres?sslmode=disable" go test -count=1 ./...`.
Never point it at the hosted project.
