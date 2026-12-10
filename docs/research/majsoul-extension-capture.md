# Research: capturing Mahjong Soul games in the browser extension

> **History only (D-077):** Logs does not connect to Mahjong Soul. Kept for reference.

> Researched 2026-12-03. **[V]** verified by reading code, **[I]** inferred, **[?]** needs a real capture to confirm.

## What the two userscripts do [V]
[AsaChiri/majsoul-naga](https://github.com/AsaChiri/majsoul-naga) (MIT, last commit 2026-10-03) and
[honvl/Majsoul-to-NAGA](https://github.com/honvl/Majsoul-to-NAGA) (MIT; since 2026 it ships AsaChiri's code) are
the same approach:

- **Why in-page:** their notes say Mahjong Soul now **blocks programmatic API login (error 151)** and no longer
  exposes the `GameMgr`/`app` globals older scripts called. So server-side fetching through a simulated client got
  harder, and in-page capture is what still works.
- **Hook:** at `document-start` on `game.maj-soul.com/1/*`, `mahjongsoul.game.yo-star.com/*` and
  `game.mahjongsoul.com/*`, they replace `window.WebSocket` with a Proxy. `send` is watched for an RPC request frame
  (`[2, idxLo, idxHi, Wrapper]`) whose method is exactly `.lq.Lobby.fetchGameRecord`; the response frame
  (`[3, idxLo, idxHi, Wrapper]`) with the same index is kept.
- **Decode:** a ~60-line generic protobuf wire decoder keyed by field numbers, with no `liqi.json` schema bundled,
  so unrelated proto churn doesn't break it. `ResGameRecord`: `head` (3) = `RecordGame` {uuid 1, start_time 2,
  end_time 3, config 5 → mode, accounts 11 {account_id 1, seat 2, nickname 3}, result 12 {players: seat 1,
  total_point 2, part_point_1 3}}; `data` (4) = inline record blob, or `data_url` (5) for large records, fetched
  separately. The blob is a `Wrapper` → `GameDetailRecords` → per-action `Wrapper`s (`RecordNewRound`,
  `RecordDealTile`, `RecordDiscardTile`, `RecordChiPengGang`, `RecordHule`, …).
- **Convert:** to tenhou.net/6 JSON (tiles, melds, riichi, pao, multi-ron, yaku, scores), checked by a golden test
  against tensoul-py. 4-player only.
- **Trigger:** the user opens a replay, then presses `s`.

## How this maps to anyRiichi
The same hook fits our extension as a content script in the page's **MAIN world** at `document_start` (MV3 supports
`world: "MAIN"`), which passes selected frames to our isolated content script with `window.postMessage`, then to
the background worker, which already holds the anyRiichi token (D-061).

Three moments worth capturing:

| When | Frame | What we get | Confidence |
|---|---|---|---|
| User opens a replay | `.lq.Lobby.fetchGameRecord` response | **Full log** (inline or `data_url`) + header | [V] (both scripts) |
| User opens their game records list | `.lq.Lobby.fetchGameRecordList` (and V2 variants) response | **Headers of recent games**: uuid, room, players, final points, per page | [I] method exists in liqi; shape [?] |
| A game the user plays ends | game-server `authGame` request (carries `game_uuid`) + end-of-game notification | **The uuid of each finished game**, automatically, like Tenhou's auto-submit | [?] |

- **Game IDs for every game they finish** would make Mahjong Soul as hands-off as Tenhou: the extension sends the
  uuid (and the header if it saw one). This depends on the third row, which neither script does, so it needs a
  real capture to confirm.
- **Full logs** need the user to open the replay (first row). The extension could remind them ("Open this game's
  replay to add hand-by-hand stats").
- **The records list** gives a backfill of recent games at once, like Tenhou's last 40.

## Trust: users upload what they captured
Anything the extension sends is user-controlled, so:
- **Headers** (players, room, final points) for ranked Gold-room-and-above games can be checked against Amae Koromo
  (D-034), which records those games independently. A match marks the game confirmed.
- **Full logs** are checked for internal consistency: round score deltas must add up to the header's final points,
  and the header must match Amae Koromo where it has the game. If `data_url` turns out to be a plain CDN link
  [?], our server could download the blob itself instead of trusting the upload.
- Unconfirmable games (Bronze/Silver, friendly rooms, events) can count only toward the uploader's own pages, or be
  left out, as with Tenhou's ranked-only rule.

## Identity
The logged-in client knows its own `account_id` and nickname. The extension could report it at connect time as a
claim, like a Tenhou name, but it's user-controlled. Verification would be by log count (as D-011/D-022: N games
containing that account id whose headers Amae Koromo confirms) rather than trusting the report.

## Server-side fetching instead
Simulating the Yostar passport login to fetch records ourselves: the scripts' note about error 151 says the
password-style login is blocked; EN/JP need the passport token flow with refresh (Q-061). It's fragile, needs our
own game account, and is what Yostar's ToS §1.D aims at (bots, non-official clients, deciphering transmissions).
The extension route uses the user's own session on their own data in their own browser, so it is lower risk, but
§1.D's "deciphering transmissions" still literally covers it. Worth saying plainly to users (Q-052).

## Costs and risks
- **Store review:** new host permissions for three Mahjong Soul domains, and a MAIN-world script that wraps
  `WebSocket`. Both need justifying in the listing. Ship as an extension update after 0.1.0 is approved.
- **Breakage:** Mahjong Soul updates can change frames. The field-number decoder survives most changes; method
  names are matched exactly.
- **Server work:** a Go decoder for `ResGameRecord` and the action records (port of the converter's logic, MIT,
  credited in THANKS.md), storage like `tenhou_logs.raw_gz`, a Mahjong Soul ruleset table (D-017), and rank rules.

## Real capture, 2026-12-04 (EN server, owner's account; file kept out of the repo) [V]
Hosts: `engs.mahjongsoul.com` (lobby and game sockets), `engsbk.mahjongsoul.com` (a second lobby socket). The
redaction held: no long unmasked strings in the file.

| Moment | Frames | What they carry |
|---|---|---|
| Open game records | `.lq.Lobby.fetchGameRecordListV2` (request: filters; reply: an iterator token, times) then `.lq.Lobby.fetchNextGameRecordList` | A page of **game summaries**: per game `2` uuid, `3` start, `4` end (unix s), `5` category (4 = ranked, 1 = friendly), `6` mode, `7` players: `1` seat (1-based), `2` account_id, `3` nickname, `4` rank {id, pt} at the time, `5` 3p rank, `8` final points, plus small per-player counters (`9`–`13`, still to name) |
| Open a replay | `.lq.Lobby.fetchGameRecord` | `3` header (uuid, start, end, `5` config incl. the full rule set: start points, uma −5/−15 etc.) and **`4` the log inline** (`.lq.GameDetailRecords`, version 210715, a list of action records: `RecordNewRound`, deals, discards, …). No `data_url` for this game; the owner reports `data_url`, when present, needs auth |
| Match found | `.lq.NotifyMatchGameStart` (lobby socket) | `1` game server, `2` connect token (redacted), **`3` game uuid**, `4` mode_id (24 here), `5` "zone" |
| Join the game | `.lq.FastTest.authGame` (new socket) | request: `1` **the user's account_id**, `2` token (redacted), `3` game uuid; reply: `2` all players (account_id, nickname, ranks), `5` game config (mode_id) |
| Game ends | `.lq.NotifyGameEndResult` (~16 min later, game socket) | per seat: `1` seat, `2` point change, `3` final score, `5` **rank-point change** (+192 / −7 / −239), `6` coins. No uuid: pair it with the start frames of the same socket |
| Afterwards | `.lq.NotifyGameFinishRewardV2` | mode, the user's rank before/after (e.g. 20401 762 → 755) |

Takeaways:
- **Automatic per-game submission works**: uuid + players at the start, results at the end, all from frames the
  client receives anyway. No request of our own needed.
- **The records list is a ready-made backfill** of recent games with every player's account id and final points.
- **Full logs** arrive only when the user opens a replay. The extension could ask for the record itself over the
  page's socket after each game (one `fetchGameRecord` per game the user played), but that's the extension acting
  as a client, not just listening: an owner decision (ToS §1.D).
- A nickname can look like a valid protobuf message to a schemaless decoder (one did here), so the production
  decoder must use known field types for the frames we read.

## Originally open (now answered above)
1. Does `data_url` appear for real records, and does it need auth?
2. The response shape of `fetchGameRecordList` (and V2).
3. Which frames carry the game uuid at game start, and which mark the end.
