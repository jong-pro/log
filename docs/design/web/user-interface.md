# User interface

Status: **Proposed — direction reviewed by owner 2026-11-25** · Mockups: [design canvas](https://claude.ai/artifact/7Xck63BrfEFUchViwVWgRv) (private) · [repo mirror](mockups/)

## Screens (mocked)
1. **Player page — desktop**: identity chips (platform logo, rank, pt), filter bar (platform All/MS/Tenhou, 4P/3P, lobby chips, East/South, Ranked/Tournament, period), KPI row, placement distribution per platform, rank-progress chart, stats tabs (Overview, Riichi, Calls & defense, Hand value, Luck, Opponents) with percentile bars, recent-games table (normalized ±pt + raw score, rank-pt delta, promotion/demotion badge & tinted row, log link per visibility).
2. **Player page — phone**: same content stacked; filter chips scroll horizontally; game cards with result, rank-pt delta, promotion badge.
3. **Settings**: one linked account per platform; Tenhou verification paths; log privacy (Public default, or Private — D-051); sign-in (Google/Email/Discord).
4. **Submit game logs**: unified paste box with platform detection & ranked-only validation; games-missing-a-log list; extension card (MS + Tenhou); Tenhou premium import; detailed-stats coverage.
5. **Sign in & first-login flow** (approved 2026-11-30, D-054) — separate pages: **Sign in / create account** (Google, Discord, email + password; no 2FA). After the account is created, a three-step **first-login flow**: (1) link Tenhou — **Tenhou ID first** (instant verification, recommended), with a quieter "Search by name instead" (prefix search over known players; the unverified warning appears only after a name is picked, nudging back to ID verification) (D-052); skip allowed; Mahjong Soul shown as coming soon, then log privacy (Public preselected and marked recommended, or Private — D-051) → user's page.

## Conventions
- Placement colours (colour-blind-safe, differ in lightness): 1st `#1E3A8A`, 2nd `#5B8DEF`, 3rd `#C4C7CF`, 4th `#E8590C`.
- Fonts: Inter (UI), Space Grotesk (numbers/headings), Noto Sans JP (Japanese).
- Accent teal `#0F6E66` — placeholder brand (Q-080).
- Official platform icons for platform identity (D-018, Q-081).
- Every stat has a formula tooltip; metrics added later show "data since".
- Mobile-first: touch targets ≥ 44 px, no horizontal page scroll; wide tables scroll inside a box.

## Following (approved 2026-12-02, D-068)
Signed-in users follow individual **players** (platform accounts, not anyRiichi users) with a ★ in the top-right
corner of the player page. A **Following** nav link opens `/[lang]/following`: a news feed of the followed
players' games, newest first, one row per game. It reuses the Recent games design (D-064) with the followed
players' cells highlighted, adds their rank-pt change and promotion/demotion events, has the filters All / Rank
changes / Big hands, and shows a side list of followed players. It has no aggregate stats. Follows are private.
Comments, reactions and notifications are parked (Q-088). Mockup: `Following.dc.html`.

## Header and dark mode (approved 2026-12-02, D-069)
Header: logo · ★ Following · Submit logs · @handle menu (My page, Settings, Language, Theme, Sign out; icons). Signed out: 🌐 menu + Sign in.
Theme follows the system unless overridden in the menu (cookie `ar_theme`). Colours are semantic tokens (`apps/web/src/app/globals.css`):
never hard-code hex in components. Use `text-neg`, `bg-sunken`, `text-on-accent` and so on, so dark mode keeps working.

## Not yet mocked
Home/search, leaderboards, combined cross-platform stats on the `/@handle` page (v1 built, D-062), Japanese locale, game detail page, AI-review export menu, admin/operator console.

## Prototype pages (2026-11-26, not the final design)
To verify Tenhou ingestion end to end, the web app has minimal pages built from the mockup tokens:
home search (`/[lang]` → `/[lang]/search?q=`, Tenhou name prefix) and a Tenhou player page
(`/[lang]/tenhou/[name]`: per-mode games / avg placement / avg ±pt / placement bar / latest rank, and
the 50 most recent games with score, ±pt and rank pt). Data is read server-side from public tables
via PostgREST with the anon key, cached for minutes (`use cache`). The full player page from the
mockups replaces these once its design is implemented.

Added 2026-11-30: a **Detailed stats** panel on the Tenhou player page (mode toggle 3P/4P, tabs Overview / Riichi /
Calls & defense / Hand value / Luck, each stat with sample size and formula tooltip, coverage line; percentiles
later), and the standalone **Submit logs** page `/[lang]/submit` (#29: paste box with live detection, the
user's submissions with fetch status that refreshes while pending, Tenhou detailed-stats coverage, extension
teaser). Missing-log list (#30) and premium import (#49) are not built yet. A room filter (`?room=` lobby, `?length=` east/south; chips as shareable links) applies to the placement cards, detailed stats and recent games; rank stays per mode (Tenhou ranks are per 3P/4P, not per room). The recent-games table follows D-055 and D-057: dan at the game + rank-pt change (no pt totals), and a Log icon column linking to tenhou.net/0/ as each player's visibility allows (`rpc/tenhou_log_links`, fetched per request because it depends on the viewer). Players sit in a 2×2 grid (finishing order) with Baiman / Sanbaiman / Yakuman badges for each player's best hand and a "Big hands only" filter (D-064; games with a full log only).
