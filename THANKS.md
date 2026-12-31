# Thanks

anyRiichi stands on work done by other people. This file records every project, site and data
source whose information, data, code or ideas we have used — what we took, and where it lives in
this repo. **Add an entry whenever we build on someone else's work** (see CLAUDE.md).

Taking facts (rules, formats, IDs) from a project is not the same as copying its code. Where we
ported logic, the licence is noted; projects without a licence are only read for understanding and
reimplemented.

## Inspiration for the product

| Who | What we took | Where |
|---|---|---|
| **Amae Koromo** (雀魂牌谱屋) by SAPikachu — [amae-koromo.sapk.ch](https://amae-koromo.sapk.ch), [source](https://github.com/SAPikachu/amae-koromo) (MIT) | The whole idea of a player-centric Mahjong Soul stats site; player page layout, stat set, percentile histograms, stable-rank estimate, filters, leaderboards | `docs/research/amae-koromo.md`, `docs/design/product/related-projects.md`, mockups |
| **Nodocchi** (のどっち) — [nodocchi.moe](https://nodocchi.moe) | The Tenhou counterpart: dan/R estimation by replaying games, rank progression charts, promotion/demotion log, streaks, time-of-day analysis | `docs/research/tenhou-and-nodocchi.md`, `docs/design/storage/statistics-model.md` |

## Rules and data

| Who | What we took | Where |
|---|---|---|
| **Tenhou** (天鳳) by C-EGG — [tenhou.net/man](https://tenhou.net/man/) | Official ranked rules: placement points per lobby, last-place losses, promotion thresholds, starting points, R formula; log-ID and rule-code formats; `sc/raw` result files and usage rules | `packages/shared/rules/tenhou.json`, `packages/shared/src/tenhouRule.ts`, `docs/research/tenhou-and-nodocchi.md` |
| **Tenhou Android app** (天鳳, `net.tenhou.WebBrowser20161220`) by C-EGG | Inspected only (manifest, `config.xml`, bundled `index.html`; no decompiling, no code taken): that it is a Cordova shell around the tenhou.net/3 client, which WebView behaviours it relies on, and that its storage is the app's file origin | `docs/design/extension/android-app.md` |
| **Amae Koromo** — `src/data/types/{level,metadata,gameMode}.ts` @ 78bb145 (MIT) | Mahjong Soul level ids, level max points, last-place penalties, room bonuses, Konten (Celestial) rules and the level-adjustment algorithm (ported to TS and Go) | formerly `packages/shared/rules/majsoul.json` + Mahjong Soul rules in `rules.ts` / `worker/internal/rules`; removed with Mahjong Soul (D-077), in git history |
| **4n3u/MajsoulData** — [github](https://github.com/4n3u/MajsoulData) | Export of Mahjong Soul's own `desktop/matchmode` table: room mode ids and placement bonuses for every ranked room (used to verify, facts only) | formerly `packages/shared/rules/majsoul.json` (D-049); removed (D-077) |
| **Japanese Mahjong Wiki** — [riichi.wiki/Mahjong_Soul](https://riichi.wiki/Mahjong_Soul) | Mahjong Soul Bronze/Silver room bonuses and rank-point worked examples | formerly `packages/shared/rules/majsoul.json` (D-048); removed (D-077) |
| **npmahjong** — [rank-up guide](https://npmahjong.com/blog/mahjong-soul-rank-up-guide) | Cross-check of Mahjong Soul room bonuses and per-placement totals | D-048; removed (D-077) |
| **RiichiNomi/ronnie** — [github](https://github.com/RiichiNomi/ronnie) | Confirmation that custom-room `mode` values 11–14 are 3-player | research only |
| **InjusticeJudge** (Longhorn-Riichi) — [issue 37](https://github.com/Longhorn-Riichi/InjusticeJudge/issues/37), and **mahjong_soul_api** (MahjongRepository) — [github](https://github.com/MahjongRepository/mahjong_soul_api) (no licence: read for understanding only) | The current Mahjong Soul login order (`requestConnection` before `oauth2Auth`, which explains error 151) and the login messages' field numbers | `apps/web/src/lib/majsoul.ts` (D-084) |
| **vg-mjg/majsoul-api** — [github](https://github.com/vg-mjg/majsoul-api) (MIT) | Reference for talking to Mahjong Soul's API and its protobuf definitions | research only; Mahjong Soul dropped (D-077) |

## Formats, converters and review tools

| Who | What we took | Where |
|---|---|---|
| **tenhou.net/6 JSON format** (Tenhou) | Canonical interchange format for full game logs (D-021) | `docs/design/worker/log-conversion.md` |
| **tensoul** (MIT), **Majsoul-to-NAGA** by honvl — [github](https://github.com/honvl/Majsoul-to-NAGA) (MIT) | Reference for converting Mahjong Soul records to tenhou.net/6 | `docs/research/platforms-and-review-tools.md` |
| **Euophrys/tenhou-log** — [github](https://github.com/Euophrys/tenhou-log) | Tenhou client `localStorage` log-list format (for the browser extension); mjlog XML tag reference (INIT, draws/discards, N meld codes, REACH, AGARI, RYUUKYOKU) used by our parser; AGARI yaku/yakuman id table | `docs/design/extension/browser-extension.md`, `worker/internal/tenhou/mjlog.go`, `packages/shared/rules/yaku.json` |
| **ApplySci** — [Tenhou score pane](https://github.com/ApplySci/tenhou-scorepane) (GPL-3.0), [Tenhou English UI](https://gitlab.com/ApplySci/tenhou-english-ui) (MIT) | Read for compatibility (no code used): which tenhou.net pages they run on, their DOM observers and overlays, so our extension's toast coexists with them. English UI (MIT): its English room names ("4 Ippan Hanchan", "Akanashi", "Nashinashi") are the wording of our English room labels | `docs/design/extension/browser-extension.md`, `apps/web/src/lib/room-label.ts` |
| **Benawii's Tenhou log collector** | Windows client log-list format | `docs/research/platforms-and-review-tools.md` |
| **CityLogs** (`rc.honk.li`), cht33's Riichi City parser, EpicOrange's converter, InjusticeJudge | Riichi City log handling (read for understanding; post-v1) | `docs/research/platforms-and-review-tools.md` |
| **Mortal** / [mjai.ekyu.moe](https://mjai.ekyu.moe/), **NAGA** ([naga.dmv.nico](https://naga.dmv.nico/)), **Gokujan** (ex-Bigcoach) | AI-review targets we link out to; input formats they accept | `docs/research/platforms-and-review-tools.md` |
| **AsaChiri** — [majsoul-naga](https://github.com/AsaChiri/majsoul-naga) (MIT), also shipped as **honvl**'s [Majsoul-to-NAGA](https://github.com/honvl/Majsoul-to-NAGA) | The in-page capture approach for Mahjong Soul: wrapping the page's WebSocket at document start, the request/response/notification frame layout, a field-number protobuf decoder, and the `ResGameRecord` field numbers (uuid, accounts, result, data / data_url). Our decoder is a fresh TypeScript implementation of the same idea | `apps/web/src/lib/majsoul.ts` (D-084); formerly `apps/extension/src/mscapture/` (removed, D-077); `docs/research/majsoul-extension-capture.md` |

## Built with

Open-source software this repo depends on directly: Next.js and React (MIT), Tailwind CSS (MIT),
Supabase, its CLI, `@supabase/supabase-js` and `@supabase/ssr` (MIT/Apache-2.0), PostgreSQL (PostgreSQL licence), pgx (MIT), sqlc (MIT),
coder/websocket (ISC),
Vitest (MIT), TypeScript (Apache-2.0), Go (BSD-3-Clause). Fonts: Inter, Space Grotesk and
Noto Sans JP (SIL OFL) via Google Fonts.
