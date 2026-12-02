import type { Dictionary } from "@/app/[lang]/dictionaries";

/**
 * Compact room label for game lists: "4P Joukyuu", "3P Tokujou East", "4P Houou Rapid East" / 「四麻 上級 東速」.
 * South is the standard length, so only East (and the rapid speed) is spelled out.
 */
export function roomLabel(r: { players: number; lobby: string; length: string; speed?: string | null }, dict: Dictionary): string {
  const p = dict.player;
  const lobby = dict.lobby[r.lobby as keyof Dictionary["lobby"]] ?? r.lobby;
  const rapid = !!r.speed && r.speed !== "normal";
  const extra = [rapid ? p.rapid : "", r.length === "east" ? p.east : ""].filter(Boolean);
  const tail = p.roomOrder === "length-first" ? extra.reverse().join("") : extra.join(" ");
  return [r.players === 4 ? p.fourPShort : p.threePShort, lobby, tail].filter(Boolean).join(" ");
}
