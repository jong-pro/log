import "server-only";
import { cacheLife } from "next/cache";
import type { BigHand, BigHandClass } from "@anyriichi/shared";
import { rest } from "./supabase-rest";

export interface PlayerSummary {
  id: number;
  display_name: string;
  first_seen_at: string;
  last_seen_at: string;
}

export interface GameRow {
  game_id: number;
  seat: number | null; // 0–3 from full logs
  placement: number;
  result_pt: number;
  rank_pt_delta: number | null;
  rank_before: number | null;
  final_score: number | null;
  est_rank_after: number | null;
  est_pt_min: number | null;
  est_pt_max: number | null;
  rank_event: "promotion" | "demotion" | null;
  big_hand: BigHandClass | null; // this player's best hand in the game (D-064)
  games: {
    started_at: string;
    duration_min: number | null;
    has_full_log: boolean;
    sources: string[]; // scb | scc (Tenhou public results: exact start minute) | log
    rulesets: { players: 3 | 4; length: "east" | "south"; lobby: string; speed: string; aka: boolean; kuitan: boolean };
    game_participants: TablePlayer[]; // filled only for the games the page shows (recent, events, big hands)
  };
}

export interface TablePlayer {
  placement: number;
  name: string;
  result_pt: number;
  final_score: number | null;
  big_hand: BigHandClass | null; // best hand from the log (D-064)
  big_hands: BigHand[] | null;
}

export interface ModeStats {
  players: 3 | 4;
  games: number;
  placements: number[]; // counts per placement
  totalPt: number;
}

/** A rate as [numerator, denominator]; averages are plain numbers (null when no sample). */
export type Ratio = [number, number];

/** One mode (3p/4p) from public.tenhou_player_stats (#20). `hand` is null without full logs. */
export interface DetailedStats {
  players: 3 | 4;
  games: number;
  placements: number[];
  avg_placement: number;
  top2: number;
  avg_pt: number;
  total_pt: number;
  full_games: number;
  bust: number;
  hands: number;
  hand: Record<string, Ratio | number | null> | null;
}

/** Visible log links for a player's page (rpc tenhou_log_links; depends on the viewer, so never cached). */
export interface LogLink {
  game_id: number;
  log_id: string;
  seat: number | null;
}

/** Where "view log" links open (D-076, a profile setting): Kai by default, or Tenhou's own viewer. */
export type LogViewer = "kai" | "tenhou";

/** A log's replay link from the player's seat: Kai (kai.jong.pro/#log=…) or tenhou.net/0/?log=…. */
export const tenhouLogUrl = (l: LogLink, viewer: LogViewer = "kai") => {
  const seat = l.seat !== null ? `&tw=${l.seat}` : "";
  return viewer === "tenhou"
    ? `https://tenhou.net/0/?log=${encodeURIComponent(l.log_id)}${seat}`
    : `https://kai.jong.pro/#log=${encodeURIComponent(l.log_id)}${seat}`;
};

/**
 * The dan the player held during the game (D-057): from the full log when there is one (exact), else
 * from the replay for confirmed games (rank after, stepped back across a promotion/demotion).
 */
export function danAtGame(r: GameRow): number | null {
  if (r.rank_before !== null) return r.rank_before;
  if (!isConfirmed(r) || r.est_rank_after === null) return null;
  return r.est_rank_after + (r.rank_event === "promotion" ? -1 : r.rank_event === "demotion" ? 1 : 0);
}

/**
 * A game is confirmed once Tenhou's public results list it: only then is its exact start minute (and so
 * its order among same-hour games) known. Promotion/demotion badges need it; dan and pt change from a full log do not.
 */
export const isConfirmed = (r: GameRow) => r.games.sources.some((s) => s === "scb" || s === "scc");

export interface RoomFilter {
  lobby?: string; // ippan | joukyuu | tokujou | houou
  length?: "east" | "south";
}

export interface TenhouPlayer {
  player: PlayerSummary;
  lobbies: string[]; // lobbies the player has games in (unfiltered), lowest first
  lengths: ("east" | "south")[];
  latestRank: GameRow[]; // newest game per mode with a replayed rank (unfiltered: rank is per mode, not per room)
  recent: GameRow[];
  events: GameRow[]; // promotions/demotions among the sampled games, newest first (at most 50)
  bigHands: GameRow[]; // sampled games where this player had a baiman or better (D-064), newest first (at most 50)
  modes: ModeStats[];
  stats: DetailedStats[];
  sampled: number; // games used for stats (capped)
  handle: string | null; // anyRiichi @handle of the verified owner (D-062)
  verifiedOwner: boolean; // some user has verified this player (hides the claim banner, D-066)
}

const STATS_LIMIT = 200; // newest games read per page: recent games, rank changes and big hands come from these (D-081)
const SHOWN = 50; // recent games shown, and the cap for the rank-change and big-hand lists

export async function searchTenhouPlayers(q: string): Promise<PlayerSummary[]> {
  "use cache";
  cacheLife("minutes");
  const term = q.trim();
  if (!term || term.length > 32) return [];
  // Prefix match on the name index (D-072), most recently active first.
  const { data } = await rest<{ id: number; name: string; last_seen_at: string }[]>(
    `rpc/suggest_tenhou_players?p_q=${encodeURIComponent(term)}&p_limit=20`,
  );
  return data.map((r) => ({ id: r.id, display_name: r.name, first_seen_at: r.last_seen_at, last_seen_at: r.last_seen_at }));
}

const LOBBY_ORDER = ["ippan", "joukyuu", "tokujou", "houou"];

export async function getTenhouPlayer(name: string, filter: RoomFilter = {}): Promise<TenhouPlayer | null> {
  "use cache";
  cacheLife("minutes");
  const { data: players } = await rest<PlayerSummary[]>(
    `players?platform=eq.tenhou&platform_key=eq.${encodeURIComponent(name)}&select=id,display_name,first_seen_at,last_seen_at`,
  );
  const player = players[0];
  if (!player) return null;
  // The player's own rows only (cheap on a cold cache); table-mates are fetched below for the shown games.
  const { data: own } = await rest<(Omit<GameRow, "games"> & { games: Omit<GameRow["games"], "game_participants"> })[]>(
    `game_participants?player_id=eq.${player.id}` +
      `&select=game_id,seat,placement,result_pt,rank_pt_delta,rank_before,final_score,est_rank_after,est_pt_min,est_pt_max,rank_event,big_hand,games!inner(started_at,duration_min,has_full_log,sources,rulesets!inner(players,length,lobby,speed,aka,kuitan))` +
      // game_participants.started_at + index (player_id, started_at desc, game_id desc) (D-081): reads only these rows.
      `&order=started_at.desc,game_id.desc&limit=${STATS_LIMIT}`,
  );
  const all: GameRow[] = own.map((r) => ({ ...r, games: { ...r.games, game_participants: [] } }));
  const rows = all.filter(
    (r) =>
      (!filter.lobby || r.games.rulesets.lobby === filter.lobby) &&
      (!filter.length || r.games.rulesets.length === filter.length),
  );
  const recent = rows.slice(0, SHOWN);
  const events = rows.filter((r) => r.rank_event && isConfirmed(r)).slice(0, SHOWN);
  const bigHands = rows.filter((r) => r.big_hand).slice(0, SHOWN);
  const shownIds = [...new Set([...recent, ...events, ...bigHands].map((r) => r.game_id))];
  const params = new URLSearchParams({ p_player: String(player.id) });
  if (filter.lobby) params.set("p_lobby", filter.lobby);
  if (filter.length) params.set("p_length", filter.length);
  const [{ data: table }, { data: stats }, { data: handle }, { data: verifiedOwner }] = await Promise.all([
    shownIds.length
      ? rest<(TablePlayer & { game_id: number })[]>(
        `game_participants?game_id=in.(${shownIds.join(",")})&select=game_id,placement,name,result_pt,final_score,big_hand,big_hands`)
      : Promise.resolve({ data: [] as (TablePlayer & { game_id: number })[], count: null }),
    rest<DetailedStats[]>(`rpc/tenhou_player_stats?${params}`),
    rest<string | null>(`rpc/handle_for_player?p_player=${player.id}`),
    rest<boolean>(`rpc/player_has_verified_owner?p_player=${player.id}`),
  ]);
  const byGame = new Map<number, TablePlayer[]>();
  for (const { game_id, ...p } of table) byGame.set(game_id, [...(byGame.get(game_id) ?? []), p]);
  for (const r of all) r.games.game_participants = byGame.get(r.game_id) ?? [];
  const latestRank = [4, 3]
    .map((p) => all.find((r) => r.games.rulesets.players === p && r.est_rank_after !== null && isConfirmed(r)))
    .filter((r): r is GameRow => !!r);
  // Per-mode totals over every game (tenhou_player_stats, same room filter), not just the sampled rows (D-081).
  const modes: ModeStats[] = stats.map((m) => ({
    players: m.players,
    games: m.games,
    placements: m.placements.slice(0, m.players),
    totalPt: Number(m.total_pt),
  }));
  const present = (k: "lobby" | "length") => new Set(all.map((r) => r.games.rulesets[k]));
  return {
    player,
    lobbies: LOBBY_ORDER.filter((l) => present("lobby").has(l)),
    lengths: (["east", "south"] as const).filter((l) => present("length").has(l)),
    latestRank,
    recent,
    events,
    bigHands,
    modes: modes.sort((a, b) => b.games - a.games),
    stats,
    sampled: all.length,
    handle,
    verifiedOwner: !!verifiedOwner,
  };
}
