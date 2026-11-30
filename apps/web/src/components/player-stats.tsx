"use client";

import { useState } from "react";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { DetailedStats, Ratio } from "@/lib/tenhou-data";

type T = Dictionary["stats"];
type Kind = "rate" | "turn" | "points" | "han" | "count";

/** Tabs and the stats they show, in order (docs/design/storage/statistics-model.md §4). */
const TABS: { key: keyof T["tabs"]; stats: [string, Kind][] }[] = [
  { key: "overview", stats: [["win", "rate"], ["deal_in", "rate"], ["tsumo", "rate"], ["riichi", "rate"], ["call", "rate"], ["dama", "rate"], ["draw", "rate"], ["tenpai_at_draw", "rate"], ["avg_win_turn", "turn"]] },
  { key: "riichi", stats: [["riichi_win", "rate"], ["riichi_deal_in", "rate"], ["first_riichi", "rate"], ["chasing_riichi", "rate"], ["chased", "rate"], ["avg_riichi_turn", "turn"], ["ippatsu", "rate"], ["uradora", "rate"]] },
  { key: "calls", stats: [["call", "rate"], ["call_win", "rate"], ["call_deal_in", "rate"], ["deal_in", "rate"], ["avg_deal_in_value", "points"], ["dealer_win", "rate"]] },
  { key: "value", stats: [["avg_win_value", "points"], ["avg_han", "han"], ["mangan_plus", "rate"], ["avg_deal_in_value", "points"], ["avg_hand_delta", "points"]] },
  { key: "luck", stats: [["yakuman", "count"], ["double_riichi", "count"], ["ippatsu", "rate"], ["uradora", "rate"]] },
];

function fmt(v: Ratio | number | null | undefined, kind: Kind, lang: string): { value: string; sample?: string; pct?: number } {
  if (v == null) return { value: "—" };
  if (Array.isArray(v)) {
    const [n, d] = v;
    if (!d) return { value: "—", sample: "0" };
    const pct = (100 * n) / d;
    return { value: `${pct.toFixed(1)}%`, sample: `${n} / ${d}`, pct };
  }
  const num = Number(v);
  if (kind === "points") return { value: Math.round(num).toLocaleString(lang) };
  if (kind === "count") return { value: String(num) };
  return { value: num.toFixed(kind === "han" ? 2 : 1) };
}

/** Detailed (full-log) stats per mode, with tabs and coverage. */
export function PlayerStats({ stats, t, lang, modeLabel, submitHref }: {
  stats: DetailedStats[];
  t: T;
  lang: string;
  modeLabel: Record<3 | 4, string>;
  submitHref: string;
}) {
  const withHands = stats.filter((s) => s.hand);
  const [mode, setMode] = useState<3 | 4>((withHands[0] ?? stats[0])?.players ?? 4);
  const [tab, setTab] = useState<keyof T["tabs"]>("overview");
  const s = stats.find((x) => x.players === mode);
  if (!s) return null;
  const current = TABS.find((x) => x.key === tab)!;

  return (
    <section className="flex flex-col rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <h2 className="font-display text-xl font-semibold">{t.title}</h2>
        {stats.length > 1 && (
          <div role="group" aria-label={t.mode} className="flex overflow-hidden rounded-lg border border-line text-sm">
            {stats.map((x) => (
              <button key={x.players} type="button" aria-pressed={x.players === mode} onClick={() => setMode(x.players)}
                className={`h-9 px-3.5 ${x.players === mode ? "bg-ink font-semibold text-white" : "bg-card"}`}>
                {modeLabel[x.players]}
              </button>
            ))}
          </div>
        )}
      </div>
      <div role="tablist" className="mt-2 flex gap-1 overflow-x-auto border-b border-line px-3">
        {TABS.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={x.key === tab} onClick={() => setTab(x.key)}
            className={`h-10 shrink-0 border-b-2 px-3.5 text-sm ${x.key === tab ? "border-accent font-semibold" : "border-transparent text-muted"}`}>
            {t.tabs[x.key]}
          </button>
        ))}
      </div>
      {s.hand ? (
        <dl className="grid gap-x-7 px-5 py-3 sm:grid-cols-2 lg:grid-cols-3">
          {current.stats.map(([key, kind]) => {
            const f = fmt(s.hand![key], kind, lang);
            const label = t.labels[key as keyof T["labels"]] ?? key;
            const tip = t.tips[key as keyof T["tips"]];
            return (
              <div key={key} className="flex flex-col gap-1.5 border-b border-[#F0F0EC] py-2.5" title={tip}>
                <div className="flex justify-between gap-3 text-sm">
                  <dt>{label}</dt>
                  <dd className="m-0 font-display font-semibold tabular-nums">{f.value}</dd>
                </div>
                {f.pct !== undefined && (
                  <div className="relative h-1.5 rounded-sm bg-[#EEEEEA]">
                    <div className="absolute inset-y-0 left-0 rounded-sm bg-accent" style={{ width: `${Math.min(f.pct, 100)}%` }} />
                  </div>
                )}
                {f.sample && <span className="text-[11px] text-muted">{f.sample}</span>}
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="m-0 px-5 py-4 text-sm text-muted">
          {t.noLogs} <a href={submitHref} className="font-semibold">{t.submitCta}</a>
        </p>
      )}
      <p className="m-0 px-5 pb-4 text-xs text-muted">
        {t.coverage
          .replace("{full}", String(s.full_games))
          .replace("{games}", String(s.games))
          .replace("{hands}", String(s.hands))}
        {" "}
        {t.noPercentiles}
      </p>
    </section>
  );
}
