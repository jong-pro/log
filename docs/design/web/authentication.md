# Authentication & platform account linking

Status: **Accepted — implemented 2026-11-30** (D-003, D-009/D-066, D-010, D-011, D-051–D-054) · Related: [user model](../storage/user-model.md), [log privacy](log-submission-and-privacy.md)

## Provider — Supabase Auth
- Free to 50k MAU. Integrated with Postgres RLS (`auth.uid()`).
- Next.js via `@supabase/ssr` (cookie sessions in Server Components, Route Handlers, middleware).
- The Go worker never authenticates end users; it connects with a service role.

### V1 sign-in methods (D-010)
| Method | Notes |
|---|---|
| Google OAuth | |
| Email + password | with email confirmation & password reset |
| Discord OAuth | riichi community lives on Discord |

**Not in v1:** 2FA, X/LINE/Apple, linking/switching between sign-in methods (Q-020, Q-021).

## Linking platform accounts
- A user may link **several accounts per platform** (alts, D-066, amending D-009); each is verified on its own and a verified player belongs to one user. The main account is the first verified claim, else the earliest.
- Linking creates a `player_claim` with status `unverified → pending → verified` (or `rejected`).
- Unverified claims still show stats on the user's page; privileged actions (privacy settings applied to that player, profile hiding — Q-010) require `verified`.

### Tenhou verification (D-011)
1. **25 ranked logs**: the claim auto-verifies when the claiming user has submitted 25 ranked-game logs containing that player name. No further conditions (D-022).
2. **ID secret** (optional, instant; **the primary path offered in onboarding**, D-052) — used once to prove ownership, then deleted ("Your login information will be deleted after verifying your account."). Mechanism (D-053): the worker logs in to Tenhou once with the ID, reads the account name, logs out and discards the ID. If the player is already logged in, Tenhou refuses the second login with ERR 1004 (observed 2026-11-30; the existing session is kept), so the user is asked to log out of Tenhou and retry.
3. **Manual review** — "This account is claimed by someone else" → operator reviews evidence, may transfer.
- Auto-verified claims can be **revoked** by a stronger proof (ID secret / review).

### Mahjong Soul verification (Q-023, proposal)
- Via the browser extension: the user's in-game session proves the account id → verified.
- Fallback: put a short nonce in the in-game signature; our fetcher reads it via `fetchAccountInfo`.

## Extension authentication
See [browser-extension](../extension/browser-extension.md) (Q-050).

## Implementation (2026-11-30)
- **Supabase Auth config** is versioned in `supabase/config.toml` (`[auth]`, `[auth.external.google|discord]`, secrets via
  `env(...)` from `.env`); check with `npx supabase@3.5.0 config diff --remote <ref>`, then `config push --remote <ref>` (CLI 3.5.0; `config.toml` migrated to its schema 2026-12-02).
  Site URL `https://log.jong.pro` (D-073; was anyriichi.com, D-067); redirect allow-list: localhost, `log.jong.pro`, `anyriichi.com`, the old `anyriichi.vercel.app` and `anyriichi-*-joshk0.vercel.app` previews.
  Email confirmation on, password ≥ 8, no MFA (D-010).
- **Web:** `@supabase/ssr` cookie sessions. `proxy.ts` refreshes the session only when an `sb-` cookie is present (anonymous
  visitors pay nothing). Server Actions in `lib/actions/auth.ts` (password, sign-up, OAuth, reset, sign-out); `/[lang]/auth/callback`
  exchanges OAuth/PKCE codes and email tokens; session reads sit behind `<Suspense>` (Cache Components).
- **Pages:** `/[lang]/signin` (tabs: sign in / create account / reset), `/[lang]/account/password`, and the first-login flow
  `/[lang]/welcome` → `/welcome/link` → `/welcome/privacy` → `/welcome/first-log` (D-054). `profiles.onboarded_at` marks it done.
- **Schema** (`20261130000000_accounts.sql`): `profiles` (auto-created by trigger; `log_visibility` public|private, D-051),
  `player_claims`, `log_submissions`, `private.tenhou_id_verifications`. Users write only through security-definer RPCs:
  `claim_player`, `request_tenhou_id_verification`, `tenhou_id_verification_status`, `submit_logs`, `my_log_submissions`.
- **Tenhou ID verification (D-053):** the RPC stores the ID and enqueues `tenhou.verify_id` (max 1 attempt, ≤ 5 requests/user/hour).
  The worker (`internal/tenhou/login.go`) opens the Tenhou web-client websocket, sends `HELO name=<ID>`, reads `uname` from the
  reply and disconnects before authenticating; an `ERR` reply (e.g. already logged in) fails with "log out of Tenhou and retry".
  The ID is erased from the row after the attempt whatever the outcome and is never logged. A verified ID revokes another user's
  verified claim on that player (D-011). `worker check-tenhou-id` (with `TENHOU_TEST_ID` in the environment) tests a real ID.
- **Email delivery:** Supabase's built-in mailer only delivers to the project's team members, at ~2 emails/hour. Public
  email sign-up needs custom SMTP before launch (Google/Discord sign-in is unaffected).
