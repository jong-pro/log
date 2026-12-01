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

/** Splits new finished games into the user's own and ones played by another account in this browser. */
export function classify(entries: Entry[], handled: ReadonlySet<string>, name: string): { mine: Entry[]; others: Entry[] } {
  const fresh = entries.filter((e) => !handled.has(e.log) && isRankedPublic(e) && isFinished(e));
  return {
    mine: fresh.filter((e) => e.uname.includes(name)),
    others: fresh.filter((e) => !e.uname.includes(name)),
  };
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
