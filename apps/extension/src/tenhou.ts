/**
 * Tenhou web client's local game list (docs/design/extension/browser-extension.md): localStorage `log0`…`log39`
 * on the tenhou.net origin, a ring buffer whose next slot is `lognext`. Pure functions, unit-tested.
 */
import { parseLogRef } from "@anyriichi/shared";

export const SLOTS = 40;

export interface Entry {
  log: string; // log id, e.g. 2026110704gm-0001-0000-7d66651a
  lobby: number; // 0 = public lobby (ranked rooms); private lobbies are non-zero
  uname: string[]; // players, seat order
  sc: number[]; // per seat: raw score / 100, ±pt
}

/** Reads every slot; skips empty or malformed ones. `get` is localStorage.getItem. */
export function readSlots(get: (key: string) => string | null): Entry[] {
  const out: Entry[] = [];
  for (let i = 0; i < SLOTS; i++) {
    const raw = get(`log${i}`);
    if (!raw) continue;
    try {
      const v = JSON.parse(raw) as { log?: unknown; lobby?: unknown; uname?: unknown; sc?: unknown };
      if (typeof v.log !== "string" || !Array.isArray(v.uname)) continue;
      const sc = typeof v.sc === "string" && v.sc.trim() !== "" ? v.sc.split(",").map((x) => (x.trim() === "" ? NaN : Number(x))) : [];
      out.push({ log: v.log, lobby: Number(v.lobby ?? -1), uname: v.uname.map(String), sc });
    } catch {
      // not ours to fix: ignore
    }
  }
  return out;
}

/** Public-lobby ranked games (D-012) that aren't guest games. */
export function isRankedPublic(e: Entry): boolean {
  if (e.lobby !== 0) return false;
  const ref = parseLogRef(e.log);
  return !!ref && !("error" in ref) && ref.platform === "tenhou" && ref.ranked;
}

/**
 * The client writes a slot when a game STARTS (no scores yet) and fills `sc` when it ends. A game is finished
 * once every seated player has a raw score and ±pt. Unfinished slots are left for a later scan.
 */
export function isFinished(e: Entry): boolean {
  const seated = e.uname.filter((n) => n !== "").length;
  if (seated < 3) return false;
  const vals = e.sc.slice(0, seated * 2);
  if (vals.length !== seated * 2 || !vals.every((v) => Number.isFinite(v))) return false;
  // A finished game always has non-zero ±pt (uma); all-zero pts would be starting placeholders.
  return vals.some((v, i) => i % 2 === 1 && v !== 0);
}

export const OVER_AFTER_MS = 3 * 60 * 60 * 1000; // no ranked game lasts this long after its start hour

/** Start of the game's hour (log ids carry YYYYMMDDHH in Japan time), in ms since the epoch. */
export function startHour(logId: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})gm-/.exec(logId);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]! - 9) : null;
}

/**
 * Over: finished (scores recorded), or started long enough ago that it must have ended. A game that ended while
 * the client was disconnected never gets scores, but its log exists, so it's still submitted.
 */
export function isOver(e: Entry, now: number): boolean {
  if (isFinished(e)) return true;
  const start = startHour(e.log);
  return start !== null && now - start >= OVER_AFTER_MS;
}

/**
 * Splits new games that are over into the user's own (played by any of their linked names: alts are allowed,
 * D-066) and ones played by an account in this browser that isn't linked.
 */
export function classify(entries: Entry[], handled: ReadonlySet<string>, names: string | readonly string[], now = Date.now()): { mine: Entry[]; others: Entry[] } {
  const fresh = entries.filter((e) => !handled.has(e.log) && isRankedPublic(e) && isOver(e, now));
  const mine = (e: Entry) => myName(e, names) !== null;
  return { mine: fresh.filter(mine), others: fresh.filter((e) => !mine(e)) };
}

/** Which of the user's linked names played this game, or null. */
export function myName(e: Entry, names: string | readonly string[]): string | null {
  const list = typeof names === "string" ? [names] : names;
  return e.uname.find((n) => n !== "" && list.includes(n)) ?? null;
}

/** The player's placement (by ±pt, which includes uma) and ±pt in a game, or null if absent. */
export function resultOf(e: Entry, name: string): { place: number; pt: number } | null {
  const seat = e.uname.indexOf(name);
  const pts = e.uname.map((_, i) => e.sc[i * 2 + 1]);
  const pt = pts[seat];
  if (seat < 0 || pt === undefined || Number.isNaN(pt)) return null;
  return { place: 1 + pts.filter((p) => p !== undefined && p > pt).length, pt };
}

/** Short room label in Tenhou's own style, e.g. 四特南, 三鳳東. */
export function roomLabel(logId: string): string {
  const ref = parseLogRef(logId);
  if (!ref || "error" in ref || ref.platform !== "tenhou") return "";
  const level = { ippan: "般", joukyuu: "上", tokujou: "特", houou: "鳳" }[ref.rule.level];
  return `${ref.rule.players === 3 ? "三" : "四"}${level}${ref.rule.length === "south" ? "南" : "東"}`;
}

export const SLOW_MS = 15_000;
export const FAST_MS = 3_000;
export const FAST_MAX_MS = 2 * 60 * 60 * 1000; // stop fast polling for a game that never gets its scores

/**
 * Poll interval: fast while a ranked game that started during this page's life is still being played (its
 * slot has no scores yet), slow otherwise. Slots already unfinished on the first scan (games that ended while
 * disconnected, so the client never recorded scores) are in `ignore` and never speed polling up. `firstSeen`
 * holds when each unfinished slot was first seen, for the 2-hour cap.
 */
export function pollDelay(entries: Entry[], ignore: ReadonlySet<string>, firstSeen: ReadonlyMap<string, number>, now: number): number {
  const playing = entries.some((e) => !ignore.has(e.log) && isRankedPublic(e) && !isOver(e, now)
    && now - (firstSeen.get(e.log) ?? now) < FAST_MAX_MS);
  return playing ? FAST_MS : SLOW_MS;
}
