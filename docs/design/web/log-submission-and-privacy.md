# Log submission & privacy

Status: **Accepted** (D-007, D-008 as amended by D-051, D-012, D-013, D-015, D-019) with open sub-questions Q-012, Q-013

## Constraints
- **Tenhou ToS**: no redistribution of log files/index; no service where the general public downloads Tenhou logs. Derived stats are fine (Nodocchi model). → We **never expose log links publicly by default**; replays open on tenhou.net, never served by us.
- Amae Koromo also masks game links (via `view_game` redirect). We follow the same principle for Majsoul.

## Submission channels
| Channel | Platforms | Notes |
|---|---|---|
| Paste box (one per line, or one at a time on mobile) | Tenhou, Majsoul | Platform auto-detected (D-013) |
| Browser extension | Tenhou, Majsoul | [extension doc](../extension/browser-extension.md) |
| Tenhou premium import | Tenhou | `tenhou.net/mjlog.html` by Tenhou ID (D-015, Q-033) |
| Worker (public feeds) | Tenhou 鳳凰 (`scc`) | ingested automatically, still subject to visibility rules |

### Detection patterns (validated against `docs/research/sample-logs.md`)
- **Tenhou — match the log ID only, ignore the URL.** Viewer paths vary (`/0/`, `/3/`, `/6/`, …) and hosts/params change, so
  detection never looks at the URL. If this regex matches anywhere in the input, it **is** a Tenhou log (bare ID or inside any URL):
  ```
  (?<![0-9A-Za-z])(\d{10}gm-[0-9a-f]{4}-\d{4,5}-x?[0-9a-f]{8,16})(?![0-9A-Za-z])
  ```
  Parts: `YYYYMMDDHH` (JST) · `gm` · 4-hex rule code · 4–5 digit lobby (`0000` ranked, `0001` L-lobby, `1xxxx` C-lobby) ·
  8-hex hash (or `x` + 12-hex obfuscated hash on older client IDs). An optional `tw=N` elsewhere in the input is read separately as the seat hint.
  The rule code tells players/length/lobby/speed before fetching, e.g. `0099` = 3p 南 上級, `0019` = 3p 南 一般, `0001` = 4p 東 一般,
  `00c1` = 4p 東 上級 **速** (0x40 speed bit — speed lobbies are ranked too).
  Test vectors: every Tenhou line in `docs/research/sample-logs.md` (+ bare IDs, IDs inside prose, `/6/` URLs, `x`-prefixed hashes; must not match when followed by extra alphanumerics). Shared between TS and Go via `/packages/shared` test vectors.
- **Mahjong Soul — full URL required.** A bare `YYMMDD-<uuid>` is too generic to identify the platform, so only full share
  URLs on one of the three official servers are accepted; the host also tells us the server/zone to fetch from:
  | Host | Server |
  |---|---|
  | `mahjongsoul.game.yo-star.com` | EN (International) |
  | `game.mahjongsoul.com` | JP |
  | `game.maj-soul.com` | CN (often with a `/1/` path) |
  ```
  https?://(mahjongsoul\.game\.yo-star\.com|game\.mahjongsoul\.com|game\.maj-soul\.com)/[^\s?#]*\?(?:[^\s#]*&)?paipu=(\d{6}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:_a(\d+))?(?![0-9A-Za-z-])
  ```
  Groups: host (→ server), game uuid (`YYMMDD-uuid`), optional `_a<digits>` account/seat suffix (variable length).
  Hosts corroborated by InjusticeJudge (`injustice_judge/fetch/__init__.py`), which also mentions a legacy CN host
  `majsoul.union-game.com` — not accepted for now.
- **Reject Majsoul anonymised share links:** on a known host, a `paipu=` value whose first segment isn't 6 digits / uuid isn't hex
  (e.g. `joklnq-v0zwv089-a480-6aa5-fgbo-lpnqsjsqro12_a924`) → "Anonymous share links aren't supported — use the normal share link."
  Test vectors: Majsoul lines in `docs/research/sample-logs.md` + a CN `/1/` URL, a bare id (no match), an unknown host (no match).
- Room/ranked status for Majsoul is only known after fetching the record (friendly and tournament samples must be rejected post-fetch, D-012).

### Acceptance rules (D-012)
- **Ranked games only.** Tenhou: lobby `0000` and ranked rule types. Majsoul: rank-match mode ids (Bronze→Throne, 3p/4p, East/South). Others get an inline "Not ranked — not accepted" status.
- Duplicate → "Already imported" (still links the submitter for visibility purposes).
- The worker fetches the log itself from the platform; submissions are just IDs.

### Missing-logs list (D-019)
Games known from Tenhou public results (`scb`) for the user's claimed player that have no full log → listed with date/room/placement/table. Each row has a **Submit log** button opening a modal for that game's log URL; the submitted log must match the game (start hour, room, players). On success the row disappears and the next missing game is shown (D-025).

## Visibility (D-007, D-008, D-029)
Each user has one account-wide **log visibility** setting (no per-log overrides in v1). Two options (D-051):

| Setting | Who can reach the log (replay link & per-game detail) **from this user's pages** |
|---|---|
| **Public** (default) | anyone |
| Private | the user only |

Public is the default because it makes the site more interesting. Onboarding labels it "recommended" and says what
it gives the player, so people have a reason to keep it.

**Association:** a log submitted by anyone is automatically associated with every participant who has, or later binds, a
claimed account — exactly as if each had submitted it themselves.

**Per-page evaluation:** whether a log is linked is decided separately for each participant's page using *that*
participant's setting. Example: A (Public) and B (Private) played together; A's page links the log for everyone, B's
page does not. A's choice never exposes the log through B's page; only B's experience differs. Direct log URLs are
unguessable IDs; access check = "viewer is allowed by at least one participant whose page they came from".

**Implemented (D-057):** `public.tenhou_log_links(player, game_ids)` returns a page's visible log links. Public counts only
with a **verified** claim (so nobody can publish someone else's logs by claiming their name); the claimant always sees
their own; unclaimed players' logs are not linked.

Stats (aggregates) are always visible, and there is **no profile hiding** (D-030).

## Submission rules (D-060)
- A linked Tenhou name (unverified is fine) is required; until then the paste box is locked and `submit_logs` refuses.
- A stored log that does not include the submitter's linked name is shown to them as "This game doesn't include you" (`my_log_submissions` status `not_in_game`). The log stays for everyone's stats; it never counts toward the submitter's verification.
- Submitting an already-known log is a no-op apart from recording the association.
