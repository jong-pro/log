# Browser extension

Status: **Accepted** for Tenhou v1 (D-061; scope D-014; mockup: canvas artboard
"Browser extension — Tenhou auto-submit", `web/mockups/project/Extension.dc.html`). Mahjong Soul follows later (M2/M3).

## Goals
- **Tenhou** (tenhou.net web client): watch the browser's localStorage list of the last 40 games and submit each new
  ranked game to the user's anyRiichi account; on first run, submit the ones already stored. Toast on success.
- **Mahjong Soul** (later): use the logged-in session to list the user's own paipu → bulk-submit once, then
  incremental sync; also proves account ownership (Q-023, Q-052).

## Tenhou v1

### What the client stores (tenhou.net origin, localStorage)
- `log0` … `log39`: one finished game each, JSON, e.g.
  `{"type":1,"lobby":0,"log":"2026110704gm-0001-0000-7d66651a","oya":2,"uname":["…","NoName","…","…"],"sc":"225,-17.5,…"}`
  (`uname` = the four names, `sc` = raw score/100 and ±pt per seat). **The client writes the slot when a game
  starts** (no scores yet) and fills `sc` when it ends; only finished slots (a score and ±pt for every seated
  player, some ±pt non-zero) are submitted right away; score-less ones wait until they must be over (below). Found 2026-12-01: the
  first version submitted games at their start, before Tenhou had the log (404).
- `lognext`: the ring-buffer index of the slot written next (so the newest game is `log[(lognext − 1) mod 40]`).
  We don't depend on it: we diff by log id, which also survives the buffer wrapping.

### Detection
- Content script on `https://tenhou.net/3/*` and `/4/*` (the web clients; same origin, so it sees the same storage),
  `run_at: document_idle`, **read-only** access to localStorage.
- Reads all 40 slots at start and then every 15 s (cheap; `storage` events don't fire in the tab that wrote them),
  or every 3 s while a game that started during this page's life is unfinished, so the result toast follows the
  game's end within seconds. Slots already unfinished on the first scan don't speed polling up; fast polling for a
  slot also stops after 2 h.
- Submittable once **over**: scores recorded, or the start hour (from the log id) is ≥ 3 h ago — a game that ended
  while the client was disconnected never gets scores but its log exists, so it is still submitted.
- Keeps a set of already-handled log ids in `chrome.storage.local` (per browser profile).
- Filters before submitting: `lobby === 0` (public ranked lobbies; private lobbies `L####` are excluded, D-012),
  ranked rule per the shared log-id detector (`packages/shared`), and the user's linked Tenhou name ∈ `uname`
  (else: "not your game" toast and skip — D-060 would flag it anyway). `NoName` (guest) games are skipped.
- First run after connecting: submit every eligible stored game in one request ("38 games submitted").

### Talking to anyRiichi (Q-050 → D-061: scoped extension token)
- **Connect:** the popup opens `anyriichi…/{lang}/extension/connect`. The signed-in user (Tenhou name required, D-060)
  clicks Connect; the page creates a random token, stores only its hash (`private.extension_tokens`: user, created,
  last_used, revoked), and hands the token to the extension via `chrome.runtime.sendMessage(EXT_ID, …)`
  (`externally_connectable` limited to the anyRiichi origin). The token can only submit logs and read
  "who am I" (linked name), nothing else.
- **Submit:** background service worker → `POST /api/ext/tenhou-logs` with `Authorization: Bearer <token>`; the
  route calls a security-definer RPC that checks the token hash and runs the same rules as `submit_logs`
  (linked name, ranked, re-submission no-op). No Supabase session in the extension, no cookies, works with
  third-party-cookie blocking; revocable from Settings → Browser extension ("Disconnect") or the popup.
- Why not reuse the site's session cookies: they expire hourly and refresh only on page loads, and depend on
  how Chrome treats extension requests for SameSite cookies — fragile for a background submitter.

### UI (mockup)
- **Toast** in the tenhou.net page: top-center, ~360 px, 4 s, click → the game's page on anyRiichi.
  Variants: submitted · first-run backlog · not your game (amber) · not connected: "anyRiichi extension active — Submit your Tenhou games automatically by logging in" (teal, click to connect; shown once for the games already stored).
- **Popup:** connected (linked name, submitted count, last submit, "My page", Disconnect) / not connected (Connect).
- **Settings → Browser extension:** connected browsers with last use and Disconnect; store link.

### Playing nice with other Tenhou extensions
Checked against ApplySci's **Tenhou score pane** (MV3; content script on `/0`, `/3`, `/4`; jQuery; a
`MutationObserver` on `document.documentElement`; appends a fixed pane to `body`, right side) and **Tenhou English UI**
(MV2/MV3; content script translating DOM text via a `MutationObserver`; tile-image redirects via
webRequest/declarativeNetRequest; its own fixed overlays at z-index 99999):
- Toast lives in a **closed shadow root** on one host element appended to `document.documentElement` (not `body`),
  so their observers see a single foreign node and can't restyle/translate our text; our CSS can't leak into theirs.
- Top-center placement avoids the score pane (right) and the game's own controls; `z-index` above 99999; no
  `pointer-events` except on the toast itself; host removed after the toast.
- No page globals, no DOM reads of the game, no network interception, no `webRequest` permission; only reads localStorage.
- Permissions: `storage`, `scripting` (re-inject the scanner into Tenhou tabs already open when the extension is
  installed/updated — otherwise their old copy is orphaned and misses the next game); host permissions
  `https://tenhou.net/*` and the anyRiichi origin. No `tabs`.

### Build & distribution
- `apps/extension` in the monorepo, TypeScript, MV3, bundled with esbuild (small; WXT later if Firefox needs it).
- Reuses `packages/shared` log-id detection. Unit tests for slot parsing/filtering/diffing with synthetic fixtures.
- Load unpacked for the beta; Chrome Web Store listing once approved (D-038 accounts). Open source (repo is public).

### Built (beta)
`apps/extension` (load unpacked, see its README); routes `GET /api/ext/me`, `POST /api/ext/tenhou-logs`,
`POST /api/ext/disconnect`; RPCs `create_extension_token`, `ext_whoami`, `ext_submit_logs`, `ext_revoke`,
`my_extension_tokens`, `revoke_extension_token` (migration `20261201080000_extension_tokens.sql`); connect page
`/{lang}/extension/connect?ext=<id>`; Settings → Browser extension lists connections with Disconnect.
Known gap: any extension id can open the connect page; the user must still click Connect, and the token can only
submit logs. Pin the store extension id once published.

## Open
Q-052 Majsoul API details & ToS of in-page use.
