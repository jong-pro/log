/**
 * Detect game-log references in user input (D-013, D-040).
 * - Tenhou: match the log ID anywhere; the surrounding URL is ignored.
 * - Mahjong Soul share URLs are recognised only to say they aren't supported (D-077).
 * Patterns avoid lookaround so the Go (RE2) implementation can use identical regexes.
 */
import { decodeTenhouRule, type TenhouRule } from "./tenhouRule";

export const TENHOU_LOG_ID_RE =
  /(?:^|[^0-9A-Za-z])(\d{10}gm-([0-9a-f]{4})-(\d{4,5})-x?[0-9a-f]{8,16})(?:[^0-9A-Za-z]|$)/;
const TENHOU_SEAT_RE = /[?&]tw=([0-3])(?:[^0-9]|$)/;

/** A Mahjong Soul share link on one of the official hosts. Logs doesn't support Mahjong Soul (D-077). */
const MAJSOUL_PAIPU_RE =
  /https?:\/\/(?:mahjongsoul\.game\.yo-star\.com|game\.mahjongsoul\.com|game\.maj-soul\.com)\/[^\s?#]*\?(?:[^\s#]*&)?paipu=/;

export interface TenhouLogRef {
  platform: "tenhou";
  id: string;
  seat: number | null;
  lobby: string;
  ruleCode: string;
  rule: TenhouRule;
  /** Ranked (段位戦) lobby. Only ranked logs may be submitted by users (D-012). */
  ranked: boolean;
}

export type LogRefError = { error: "majsoul_unsupported" };
export type LogRef = TenhouLogRef;

/** Parse a single line/token of user input. Returns null if it is not a recognised log reference. */
export function parseLogRef(input: string): LogRef | LogRefError | null {
  const t = TENHOU_LOG_ID_RE.exec(input);
  if (t) {
    const [, id, ruleCode, lobby] = t as unknown as [string, string, string, string];
    const seat = TENHOU_SEAT_RE.exec(input);
    return {
      platform: "tenhou",
      id,
      seat: seat ? Number(seat[1]) : null,
      lobby,
      ruleCode,
      rule: decodeTenhouRule(ruleCode),
      ranked: lobby === "0000",
    };
  }
  if (MAJSOUL_PAIPU_RE.test(input)) return { error: "majsoul_unsupported" };
  return null;
}

/** Parse multi-line pasted input: one result per non-empty line. */
export function parseLogRefs(text: string): Array<{ line: string; result: LogRef | LogRefError | null }> {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => ({ line, result: parseLogRef(line) }));
}
