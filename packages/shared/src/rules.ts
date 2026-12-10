/**
 * Ranked-game rules: normalized ±pt (D-016) and rank-point progression for Tenhou.
 * Data lives in ../rules/*.json (sources cited there); the Go port is worker/internal/rules and both
 * run the vectors in ../testdata/rules.json — change them together.
 */
import tenhou from "../rules/tenhou.json";
import type { TenhouLevel } from "./tenhouRule";

export type Platform = "tenhou";
export type Players = 3 | 4;
export type Length = "east" | "south";
export type RankEvent = "promotion" | "demotion" | null;
export type Lang = "en" | "ja";

interface Scoring {
  startPoints: number;
  returnPoints: number;
  uma: number[];
}

function scoring(platform: Platform, players: Players): Scoring {
  const s = tenhou.scoring[String(players) as "3" | "4"];
  if (!s) throw new Error(`no scoring for ${platform} ${players}p`);
  return s;
}

function checkPlacement(placement: number, players: Players): void {
  if (!Number.isInteger(placement) || placement < 1 || placement > players) {
    throw new Error(`invalid placement ${placement} for ${players} players`);
  }
}

/**
 * Normalized result in ±pt for one player: (score − return)/1000 + uma[placement], plus oka to 1st.
 * Placement is 1-based and must be the platform's own (Tenhou breaks ties by seat order).
 * Rounded to 0.1.
 */
export function resultPt(platform: Platform, players: Players, score: number, placement: number): number {
  checkPlacement(placement, players);
  const s = scoring(platform, players);
  const okaTenths = placement === 1 ? ((s.returnPoints - s.startPoints) * players) / 100 : 0;
  // Work in tenths of a point (scores are multiples of 100) to avoid float drift.
  const tenths = Math.round((score - s.returnPoints) / 100) + s.uma[placement - 1]! * 10 + okaTenths;
  return tenths / 10;
}

// ---------------------------------------------------------------- Tenhou

export interface TenhouRank {
  rank: number; // index into tenhou.json ranks (0 = 新人 … 19 = 十段, 20 = 天鳳位)
  pt: number;
}

export interface TenhouGame {
  players: Players;
  level: TenhouLevel;
  length: Length;
  placement: number;
}

export interface RankChange<S> {
  before: S;
  after: S;
  delta: number;
  event: RankEvent;
}

const TENHOU_RANKS = tenhou.ranks;
export const TENHOU_SUPPORTED_FROM = new Date(tenhou.supportedFrom);

function tenhouRankAt(rank: number) {
  const r = TENHOU_RANKS[rank];
  if (!r) throw new Error(`invalid tenhou rank ${rank}`);
  return r;
}

export function tenhouRankName(rank: number, lang: Lang = "en"): string {
  return tenhouRankAt(rank)[lang];
}

/** Rank-point change for one ranked Tenhou game. */
export function tenhouRankDelta(rank: number, game: TenhouGame): number {
  checkPlacement(game.placement, game.players);
  const r = tenhouRankAt(rank);
  if (game.placement === game.players) return r.lastPlace[game.length];
  const table = tenhou.placementPoints[String(game.players) as "3" | "4"][game.level][game.length];
  return table[game.placement - 1]!;
}

/** Apply one game: promotion at ≥ promotePt, demotion below 0 (dan only); kyu ranks floor at 0. */
export function applyTenhouGame(state: TenhouRank, game: TenhouGame): RankChange<TenhouRank> {
  const r = tenhouRankAt(state.rank);
  if (r.promotePt === null) return { before: state, after: state, delta: 0, event: null }; // 天鳳位
  const delta = tenhouRankDelta(state.rank, game);
  const pt = state.pt + delta;
  if (pt >= r.promotePt) {
    const next = state.rank + 1;
    return { before: state, after: { rank: next, pt: tenhouRankAt(next).startPt }, delta, event: "promotion" };
  }
  if (pt < 0) {
    if (r.canDemote) {
      const prev = state.rank - 1;
      return { before: state, after: { rank: prev, pt: tenhouRankAt(prev).startPt }, delta, event: "demotion" };
    }
    return { before: state, after: { rank: state.rank, pt: 0 }, delta, event: null };
  }
  return { before: state, after: { rank: state.rank, pt }, delta, event: null };
}

/**
 * Whether a Tenhou log falls under the modelled rules (played on or after tenhou.json supportedFrom).
 * Older logs are declined (D-046). The log ID starts with the JST start hour, YYYYMMDDHH.
 */
export function tenhouLogSupported(logId: string): boolean {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})gm-/.exec(logId);
  if (!m) return false;
  const started = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:00:00+09:00`);
  return started.getTime() >= TENHOU_SUPPORTED_FROM.getTime();
}
