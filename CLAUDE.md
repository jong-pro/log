# anyRiichi (now 譜 Logs, log.jong.pro) — agent instructions

**Brand (D-073):** the product is "Logs" at log.jong.pro, part of jong.pro with Kai (kai.jong.pro). User-facing
text says jong.pro; internal names (repo, packages, GCP/Vercel/Supabase projects, Go module) stay `anyriichi`.
The header app switcher lists both apps (`apps/web/src/lib/jong-apps.ts` ↔ `../kai/packages/viewer/src/apps.ts`).

anyRiichi is a web app that aggregates riichi mahjong game records
(Tenhou now, Riichi City later) and shows player-centric statistics, in English and Japanese.
Logs does not connect to Mahjong Soul (D-077): don't add Mahjong Soul ingest, linking, rules or UI.

## Where things live
- `docs/design/` — the design spec hierarchy. **Start at `docs/design/README.md`.**
  - `docs/design/00-original-spec.md` — the owner's original spec, verbatim. Do not edit.
  - `docs/design/open-questions.md` — every unresolved question, with an ID (`Q-###`). Resolve them here when they become relevant, and record the outcome in `decisions.md`.
  - `docs/design/decisions.md` — decision log (`D-###`), append-only.
- `docs/research/` — raw research notes about reference sites, platform APIs and formats. Facts tagged [V] verified / [I] inferred.
- `memory/` — durable agent memory for this project (see below).
- Backlog: GitHub issues on `jong-pro/log` (formerly joshk0/anyriichi) + the GitHub Project at users/joshk0/projects/1. Use the `gh` CLI. Initial seed: `scripts/backlog/backlog.json` + `create-backlog.sh` (idempotent).

## Working rules (from the owner)
- **Never build a design without confirmation.** Propose first (doc section, ASCII/HTML mockup, or PR), get explicit approval, then implement. Design docs carry a `Status:` line — only `Accepted` designs get implemented.
- Ask as many questions as needed; record unanswered ones in `open-questions.md` rather than guessing.
- Record memory in this repository (`memory/` or this file), **not** in the Claude account's private memory — the project may move between Claude accounts.
- Platform credentials and test game IDs live in `.env` (git-ignored). Never commit them, never paste them into issues/PRs/docs.
- Respect each platform's usage rules (e.g. Tenhou raw listing polled no more often than every 20 minutes).
- **Credit others in `THANKS.md`.** Whenever we use information, data, code or ideas from an existing project or site, add (or extend) its entry in the top-level `THANKS.md` in the same change: who, what we took, where it lives. Ported code must respect the source licence; unlicensed projects are read for understanding only.
- **Pre-prototype git workflow:** work in the local tree, let the diff build up, then commit and push directly to `main` (no small PRs). Once we reach a workable prototype, switch to targeted, readable PRs. Never push to a branch whose PR is already merged.

## Commands
`make install | dev | test | check | worker-run` (see README). pnpm runs via corepack — use `make` or
`COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm …`, not a bare `pnpm`. Supabase CLI: `npx supabase@3.5.0 …` (hosted commands need `--remote`; preview config changes with `config diff --remote <ref>` before `config push`).
Next.js is v16: read `apps/web/node_modules/next/dist/docs/` before writing web code.
Log detection lives in two implementations (TS `packages/shared`, Go `worker/internal/logref`) sharing
`packages/shared/testdata/log-refs.json` — change both together. Same for rules (±pt, rank points):
`packages/shared/src/rules.ts` ↔ `worker/internal/rules`, data `packages/shared/rules/*.json` (copied by
`make rules-sync`), vectors `packages/shared/testdata/rules.json`.

## Memory
`memory/MEMORY.md` is the index (one line per memory file). Each memory file holds one fact with
frontmatter (`name`, `description`, `type: user|feedback|project|reference`). Read the index at the
start of a session; update or delete stale entries rather than duplicating. Don't store what the code,
git history, or design docs already record.

## Tech stack (see docs/design/infrastructure/platform.md for status)
- Web: TypeScript, Next.js (App Router), Tailwind + shadcn/ui, hosted on Vercel — *accepted* (D-002, D-004)
- Auth + DB: Supabase (Auth + Postgres) — *accepted* (D-003)
- Worker: Go, standalone module, always-on GCE e2-micro (free tier) — *accepted* (D-004)
- Milestones: Tenhou MVP; Riichi City after v1; no Mahjong Soul (D-005, D-017, D-077)

## UI mockups
Live on a private Claude design canvas (link in docs/design/web/user-interface.md) and are **mirrored in
`docs/design/web/mockups/`**. After any canvas change, sync the files back into the repo (see that README).
