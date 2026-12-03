# Open questions

Resolve a question when it becomes relevant for implementation; move the answer into `decisions.md` and mark it
**Resolved → D-xxx** here (keep the row for history). Owner = who must answer.

| ID | Area | Question | Owner | Status |
|---|---|---|---|---|
| Q-010 | Privacy | Can a player **hide their profile** (opt-out) even though the data is public on the source site? Takedown process? | Owner | **Resolved → D-030** |
| Q-011 | Product | Are leagues/clubs (persona P5) in scope for v1? (assumed no) | Owner | **Resolved → D-031** |
| Q-012 | Privacy | Log visibility: account-wide only, or **per-log override** (e.g. make one game public)? | Owner | **Resolved → D-029** |
| Q-013 | Privacy | When table-mates choose different visibility, does the **strictest** setting among claimed participants win, or each uploader's choice? (Tenhou logs show all 4 hands.) | Owner | **Resolved → D-029** |
| Q-020 | Auth | LINE login for JP users (custom OIDC)? (post-v1) | Owner | Deferred |
| Q-021 | Auth | Apple login (needs $99/yr Apple dev account)? (post-v1) | Owner | Deferred |
| Q-022 | Auth | Tenhou verification tightening (post-claim logs, ≥5 days)? | Owner | **Resolved → D-022 (no conditions)** |
| Q-023 | Auth | Majsoul verification: extension-based (token proves account) vs. signature-nonce via `fetchAccountInfo`? Both? | Owner | Open |
| Q-024 | Auth | Can two users hold **unverified** claims on the same player? (proposal: yes, until one verifies) | Owner | Open |
| Q-025 | Auth | How is the Tenhou ID secret verified? Implied by D-022: we use the login info once to prove ownership, then delete it. Mechanism (log in to Tenhou? read account info?) — research needed | Claude | **Resolved → D-053** |
| Q-030 | Legal | Email C-EGG (support@c-egg.com) for explicit permission? (owner chose to follow rules: no public log links) | Owner | **Resolved → D-032** |
| Q-031 | Tenhou | Backfill beyond the ~1 year in `list.cgi?old`: yearly `scraw*.zip` currently 404 — where to get history (2009–2025)? Ask Nodocchi's author? **2026-12-02:** re-checked — page lists sizes (2025: 453M …) but every zip URL tried is 404, and `list.cgi?old` holds only the current year. Owner wants 2017-10-25 onward, all lobbies, one year at a time (disk grows ~8–10 GB per year). Options: ask Tenhou for the files; ask Nodocchi's author; otherwise only keep each year from now on. | Owner | Open |
| Q-032 | Tenhou | `mjlog2json.cgi` returns empty body to curl — what headers does it need? (fallback: convert XML ourselves) | Claude | Open |
| Q-033 | Tenhou | Response format of `tenhou.net/mjlog.html` for premium users (owner setting up paid account, D-038). | Owner | In progress |
| Q-034 | Tenhou | Should `sca` (個室) / `scf` (大会) results be ingested and shown (filterable), or only ranked `scb`/`scc`? | Owner | **Resolved → D-033** |
| Q-040 | Data | Confirm tenhou.net/6 JSON as canonical interchange format (D-021). | Owner | **Resolved → D-021** |
| Q-041 | Data | Store raw logs where? Supabase Storage vs GCS vs R2 (cost/egress). | Claude | **Resolved → D-039** (Supabase Storage) |
| Q-042 | Stats | Majsoul rank-point and uma tables per room (Gold/Jade/Throne, 3p/4p, Konten) — verify against official sources. | Claude | Resolved → D-045 |
| Q-043 | Stats | Ties in placement (Tenhou breaks by seat; Majsoul too) — confirm per platform. | Claude | Resolved → statistics-model §1 (use platform placement) |
| Q-044 | Stats | Mahjong Soul `matchmode` lists `init_point` 25000 / `back_point` 30000 (3p 35000/40000), implying Tenhou-like oka, while our ±pt uses return = start (no oka, per Amae Koromo's rank formula). Check a real record's `total_point` in M2 and fix `majsoul.json` scoring if the in-game ±pt includes oka. | Claude | Open |
| Q-050 | Extension | Extension auth to anyRiichi: Supabase session in extension vs. personal API token? | Claude | **Resolved → D-061** (scoped token via connect page) |
| Q-051 | Extension | Chrome Web Store + Firefox AMO publishing accounts (Chrome $5 one-time) — owner to create. | Owner | **Resolved → D-038** |
| Q-052 | Extension | Majsoul extension: what is the API for listing a user's paipu, and does using the user's own token in-page breach ToS? (user-side, low risk) | Claude | Open |
| Q-060 | Majsoul | Owner to request an Amae Koromo API key from SAPikachu (for `player_records`). | Owner | **Resolved → D-034** |
| Q-061 | Majsoul | Which server (CN/JP/EN) for our fetcher account? CN supports password login; EN/JP need token refresh flow. | Claude/Owner | Open |
| Q-062 | Majsoul | Should we ask SAPikachu if AK can share full logs/UUIDs, or collaborate? | Owner | **Resolved → D-034** |
| Q-070 | Infra | Domain name (anyriichi.com / .net / .app?) and who registers it. | Owner | **Resolved → D-035** |
| Q-071 | Infra | DB choice & cost: owner asked for a GCP price-out incl. free tiers and overage, and to consider Cloud Firestore (no idle cost, possible secure browser-direct reads) and similar serverless DBs, vs Supabase Free/Pro. Analysis in progress → docs/research/db-cost-analysis.md | Claude → Owner | **Resolved → D-039** |
| Q-072 | Infra | GCP project/billing account ownership; Vercel team vs personal. | Owner | **Resolved → D-035** |
| Q-080 | UI | Brand: logo/wordmark, colour palette — mockups use a placeholder 中 tile mark + teal. | Owner | **Resolved → D-036** |
| Q-081 | UI | Logo usage terms for Mahjong Soul / Tenhou icons. | Claude | Open |
| Q-082 | i18n | Japanese copy: who reviews translations? | Owner | **Resolved → D-037** |
| Q-026 | Auth | Premium import with a Tenhou ID that belongs to a *different* player than the user's already-verified Tenhou claim: block, or ask before switching? | Owner | **Resolved → D-028** |
| Q-083 | UI | Rank-progress chart with several platforms: platform picker (chip per linked platform, default most-played; proposed) vs overlay; optional "Compare" view plotting percentile within each platform? | Owner | **Resolved → D-027** |
| Q-045 | Stats | Owner idea (2026-11-30): the Tenhou ID check (D-053) logs in once — does the server's HELO reply also carry the account's current 4p/3p rank, pt and R (believed to be the `PF4`/`PF3` fields)? If so, store that snapshot at verification time as an exact anchor for the dan/pt replay (D-050), turning pt ranges into exact values from then on. Verify on the next real check (log only field names/values for the test account, never the ID). | Claude | Open |
| Q-084 | UI | Recent games table redesign (owner feedback 2026-11-30): players in finishing order with ±pt (raw scores on hover when the full log exists) replace Score/±pt; "Rank after" column; local time with JST on hover; "Rank changes only" filter so promotions/demotions are never cut off by the row cap. Mocked on the canvas (Main + PlayerMobile). | Owner | **Resolved → D-055** |
| Q-085 | Infra | Supabase disk ceiling. The disk started at 2 GB; the Nov backfill's WAL hit 90% on 2026-12-01 and Pro auto-expanded it to 8 GB (DB read-only ~01:50–01:57 UTC during the resize). With the spend cap on, 8 GB is the ceiling: at 90% the DB goes read-only (worker, sign-ups, submissions all fail). Data is ~1.4 KB/game (game + participant rows + indexes); a full-year Tenhou backfill (~11M games) is ~15 GB + WAL (max_wal_size 4 GB). Before any backfill beyond Nov 4: disable the spend cap (with a billing alert) or resize manually first — at most 4 disk changes per 24 h, 4 h cooldown each. Also consider throttling archive files to limit WAL spikes. | Owner | **Resolved 2026-12-01**: owner resized the disk ahead of the one-year backfill (`TENHOU_ARCHIVE_SINCE=2025-12-01`; Tenhou's archive starts 2026-01-01); measured ~0.85 KB/game marginal, so the year is ~8.5 GB of data + WAL. |
| Q-086 | Users | anyRiichi handle (`/@handle`, shown top-right, like X/YouTube): rules proposed — 3–15 chars `[A-Za-z0-9_]`, unique case-insensitively, case kept for display, reserved words, change once per 30 days; chosen in a new onboarding step 1 (no skip; existing users once), editable in Settings → Profile; `/@handle` page v1 = identity + linked platform accounts (combined stats with Mahjong Soul). Mockup: canvas "@handle — anyRiichi username". | Owner | **Resolved → D-062** |
| Q-035 | Tenhou | Archive sync (#15) is built on the researched `list.cgi?old` format (`{file:'2026/scb20261104.log.gz',size:…}`, files under `/sc/raw/dat/2026/`). On 2026-11-30 tenhou.net was down (all requests timed out), so the format and the endpoint's speed are not yet verified live. Check the first `tenhou archive sync` log line (in_window > 0) once Tenhou is back. | Claude | **Resolved 2026-12-01**: verified live — index 1,905 files, 40 in window, daily `2026/scb…` files ingest (~30k games/day, ~45 s each). |
| Q-087 | Social | Following (mockup `Following.dc.html`): follows are private (no follower counts), per platform account (not per anyRiichi user), signed-out star → sign-in then auto-follow, no star on your own claimed players, cap of 200 follows. Confirm or change. | Owner | **Resolved → D-068** |
| Q-088 | Social | Comments and emoji reactions on a followed player's game, and notifications for new games. Parked by the owner on 2026-12-02. | Owner | Deferred |
| Q-089 | UI | Header clean-up and dark mode (mockup `Nav.dc.html`): @handle pill opens a user menu (My page, Settings, Language, Theme System/Light/Dark, Sign out, each with an icon); Leaderboards link removed; signed-out 🌐 menu; dark palette; theme saved in a cookie, default follows the system. | Owner | **Resolved → D-069** |
| Q-090 | UI | Home page (mockup `Home.dc.html`): search suggestions (prefix match after 2 chars / 1 for Japanese, 6 results by recent activity, edge-cached `/api/suggest`, new prefix index) and an animated feed of the 20 latest ingested games (10 shown, newer ones slide in every 2 s, then stop; edge-cached page, regenerated ≤ every 5 min); placement sample removed. | Owner | **Resolved → D-072** |
