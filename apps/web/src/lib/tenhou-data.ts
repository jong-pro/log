import "server-only";
import { cacheLife } from "next/cache";
import { rest } from "./supabase-rest";

export interface PlayerSummary {
  id: number;
  display_name: string;
  first_seen_at: string;
  last_seen_at: string;
}

export interface GameRow {
  placement: number;
  result_pt: number;
  rank_pt_delta: number | null;
  rank_before: number | null;
  final_score: number | null;
  est_rank_after: number | null;
  est_pt_min: number | null;
  est_pt_max: number | null;
  rank_event: "promotion" | "demotion" | null;
  games: {
    started_at: string;
    duration_min: number | null;
    has_full_log: boolean;
    sources: string[]; // scb | scc (Tenhou public results: exact start minute) | log
    rulesets: { players: 3 | 4; length: "east" | "south"; lobby: string; speed: string };
    game_participants: TablePlayer[];
  };
}

export interface TablePlayer {
  placement: number;
  name: string;
  result_pt: number;
  final_score: number | null;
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

/**
 * A game is confirmed once Tenhou's public results list it: only then is its exact start minute (and so
 * its order among same-hour games) known. Rank / rank-pt results are shown for confirmed games only.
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
  events: GameRow[]; // every promotion/demotion among the sampled games, newest first
  modes: ModeStats[];
  stats: DetailedStats[];
  sampled: number; // games used for stats (capped)
}

const STATS_LIMIT = 1000;

export async function searchTenhouPlayers(q: string): Promise<PlayerSummary[]> {
  "use cache";
  cacheLife("minutes");
  const term = q.trim();
  if (!term) return [];
  // PostgREST ilike: escape the pattern characters the user typed.
  const pattern = encodeURIComponent(`${term.replace(/[%_*]/g, "")}*`);
  const { data } = await rest<PlayerSummary[]>(
    `players?platform=eq.tenhou&platform_key=ilike.${pattern}&select=id,display_name,first_seen_at,last_seen_at&order=last_seen_at.desc&limit=20`,
  );
  return data;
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
  const { data: all } = await rest<GameRow[]>(
    `game_participants?player_id=eq.${player.id}` +
      `&select=placement,result_pt,rank_pt_delta,rank_before,final_score,est_rank_after,est_pt_min,est_pt_max,rank_event,games!inner(started_at,duration_min,has_full_log,sources,rulesets!inner(players,length,lobby,speed),game_participants(placement,name,result_pt,final_score))` +
      `&order=games(started_at).desc,game_id.desc&limit=${STATS_LIMIT}`,
  );
  const rows = all.filter(
    (r) =>
      (!filter.lobby || r.games.rulesets.lobby === filter.lobby) &&
      (!filter.length || r.games.rulesets.length === filter.length),
  );
  const params = new URLSearchParams({ p_player: String(player.id) });
  if (filter.lobby) params.set("p_lobby", filter.lobby);
  if (filter.length) params.set("p_length", filter.length);
  const { data: stats } = await rest<DetailedStats[]>(`rpc/tenhou_player_stats?${params}`);
  const latestRank = [4, 3]
    .map((p) => all.find((r) => r.games.rulesets.players === p && r.est_rank_after !== null && isConfirmed(r)))
    .filter((r): r is GameRow => !!r);
  const modes = new Map<number, ModeStats>();
  for (const r of rows) {
    const p = r.games.rulesets.players;
    const m = modes.get(p) ?? { players: p, games: 0, placements: Array(p).fill(0), totalPt: 0 };
    m.games++;
    m.placements[r.placement - 1]!++;
    m.totalPt += Number(r.result_pt);
    modes.set(p, m);
  }
  const present = (k: "lobby" | "length") => new Set(all.map((r) => r.games.rulesets[k]));
  return {
    player,
    lobbies: LOBBY_ORDER.filter((l) => present("lobby").has(l)),
    lengths: (["east", "south"] as const).filter((l) => present("length").has(l)),
    latestRank,
    recent: rows.slice(0, 50),
    events: rows.filter((r) => r.rank_event && isConfirmed(r)),
    modes: [...modes.values()].sort((a, b) => b.games - a.games),
    stats,
    sampled: all.length,
  };
}
