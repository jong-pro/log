# Research: capturing Mahjong Soul games in the browser extension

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

## To confirm with one real capture
1. Does `data_url` appear for real records, and does it need auth?
2. The response shape of `fetchGameRecordList` (and V2).
3. Which frames carry the game uuid at game start, and which mark the end.
