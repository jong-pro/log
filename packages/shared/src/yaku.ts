/**
 * Big hands (D-064): baiman-or-better wins stored as language-neutral keys (game_participants.big_hands),
 * rendered here in English or Japanese. Yaku keys and names: ../rules/yaku.json (shared with the worker).
 */
import yaku from "../rules/yaku.json";

export type HandLang = "en" | "ja";

/** 1 baiman (8–10 han), 2 sanbaiman (11–12), 3 yakuman (any yakuman, or 13+ han kazoe). */
export type BigHandClass = 1 | 2 | 3;

export interface BigHand {
  round: number; // 0 = East 1, 4 = South 1, …
  honba: number;
  by: "ron" | "tsumo";
  points: number;
  han?: number; // absent for true yakuman
  yakuman?: string[]; // yakuman keys (true yakuman only)
  yaku?: [string, number][]; // [key, han] (baiman, sanbaiman, kazoe)
}

const names = yaku.names as Record<string, { en: string; ja: string }>;

export function yakuName(key: string, lang: HandLang): string {
  return names[key]?.[lang] ?? key;
}

const CLASS_LABEL: Record<BigHandClass, Record<HandLang, string>> = {
  1: { en: "Baiman", ja: "倍満" },
  2: { en: "Sanbaiman", ja: "三倍満" },
  3: { en: "Yakuman", ja: "役満" },
};

export function bigHandLabel(cls: BigHandClass, lang: HandLang): string {
  return CLASS_LABEL[cls][lang];
}

export function bigHandClass(h: BigHand): BigHandClass | null {
  if (h.yakuman?.length || (h.han ?? 0) >= 13) return 3;
  if ((h.han ?? 0) >= 11) return 2;
  if ((h.han ?? 0) >= 8) return 1;
  return null;
}

const WINDS = { en: ["East", "South", "West", "North"], ja: ["東", "南", "西", "北"] };

/** "East 3" / "South 1, 2 honba"; "東3局" / "南1局2本場". */
export function roundLabel(round: number, honba: number, lang: HandLang): string {
  const wind = WINDS[lang][Math.floor(round / 4) % 4];
  const n = (round % 4) + 1;
  if (lang === "ja") return `${wind}${n}局${honba > 0 ? `${honba}本場` : ""}`;
  return `${wind} ${n}${honba > 0 ? `, ${honba} honba` : ""}`;
}

/**
 * Hover lines for one big hand: what it was (yakuman names, or class + han), the yaku with han (not for true
 * yakuman), then round · win type · points.
 */
export function describeBigHand(h: BigHand, lang: HandLang): string[] {
  const ja = lang === "ja";
  const lines: string[] = [];
  if (h.yakuman?.length) {
    const count = h.yakuman.length > 1 ? ` ×${h.yakuman.length}` : "";
    lines.push(`${bigHandLabel(3, lang)}${count}: ${h.yakuman.map((k) => yakuName(k, lang)).join(" · ")}`);
  } else {
    const han = h.han ?? 0;
    const cls = bigHandClass(h);
    const label = han >= 13 ? (ja ? "数え役満" : "Kazoe yakuman") : cls ? bigHandLabel(cls, lang) : "";
    lines.push(`${label} · ${han}${ja ? "翻" : " han"}`);
    if (h.yaku?.length) lines.push(h.yaku.map(([k, n]) => `${yakuName(k, lang)} ${n}`).join(" · "));
  }
  const by = ja ? (h.by === "tsumo" ? "ツモ" : "ロン") : h.by;
  lines.push(`${roundLabel(h.round, h.honba, lang)} · ${by} · ${h.points.toLocaleString(ja ? "ja-JP" : "en-US")}`);
  return lines;
}
