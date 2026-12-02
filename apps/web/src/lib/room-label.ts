/**
 * Tenhou room label as Tenhou itself writes it (D-065).
 * - Japanese: the client's own code, e.g. 四般南喰赤, 三上東喰赤速 (喰 = kuitan, 赤 = red fives, 速 fast, 光 hikari).
 * - English: the Tenhou English UI translation's wording (ApplySci, see THANKS.md), with "4P"/"3P" for "4"/"3":
 *   "4P Ippan Hanchan", "3P Joukyuu Tonpu Fast", "4P Houou Hanchan Akanashi" (no red fives), "… Nashinashi"
 *   (no red fives, no kuitan). Kuitan off with red fives isn't a real room; it reads "Kuinashi" rather than failing.
 */
export interface RoomRule {
  players: number;
  lobby: string;
  length: string;
  speed?: string | null;
  aka?: boolean | null;
  kuitan?: boolean | null;
}

const LOBBY: Record<string, [ja: string, en: string]> = {
  ippan: ["般", "Ippan"], joukyuu: ["上", "Joukyuu"], tokujou: ["特", "Tokujou"], houou: ["鳳", "Houou"],
};

export function roomLabel(r: RoomRule, lang: string): string {
  const aka = r.aka ?? true;
  const kuitan = r.kuitan ?? true;
  const [lobbyJa, lobbyEn] = LOBBY[r.lobby] ?? [r.lobby, r.lobby];
  const east = r.length === "east";
  if (lang === "ja") {
    return `${r.players === 3 ? "三" : "四"}${lobbyJa}${east ? "東" : "南"}${kuitan ? "喰" : ""}${aka ? "赤" : ""}` +
      `${r.speed === "fast" ? "速" : r.speed === "hikari" ? "光" : ""}`;
  }
  const rules = !aka && !kuitan ? "Nashinashi" : !aka ? "Akanashi" : !kuitan ? "Kuinashi" : "";
  const speed = r.speed === "fast" ? "Fast" : r.speed === "hikari" ? "Hikari" : "";
  return [`${r.players === 3 ? "3P" : "4P"}`, lobbyEn, east ? "Tonpu" : "Hanchan", rules, speed].filter(Boolean).join(" ");
}
