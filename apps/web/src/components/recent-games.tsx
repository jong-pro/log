"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { isTenhouGuest } from "@/lib/tenhou-guest";

export interface GameView {
  key: string;
  startedAt: string; // ISO
  room: string;
  placement: number;
  players: { name: string; pt: number; score: number | null }[]; // finishing order
  pending: boolean; // not yet in Tenhou's public results: order (and so rank result) unconfirmed
  rank: string | null; // e.g. "初段 · 200 pt"
  delta: number | null;
  event: "promotion" | "demotion" | null;
  eventLabel: string | null; // e.g. "Promoted → 初段"
}

export interface RecentGamesText {
  title: string;
  date: string;
  room: string;
  place: string;
  players: string;
  rankAfter: string;
  eventsOnly: string;
  rawScores: string;
  jst: string;
  noEvents: string;
  guest: string;
  pending: string;
  placement: Record<"1" | "2" | "3" | "4", string>;
}

const placeBadge = [
  "bg-place-1 text-white",
  "bg-place-2 text-ink",
  "bg-place-3 text-ink",
  "bg-place-4 text-ink",
];

const signed = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));

const noSubscribe = () => () => {};

/** Formats in Japan time on the server and first render, then in the viewer's time zone. */
function useLocalFormat(lang: string) {
  const tz = useSyncExternalStore(
    noSubscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "Asia/Tokyo",
  );
  return (iso: string, zone = tz) =>
    new Date(iso).toLocaleString(lang, { timeZone: zone, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Recent games: players in finishing order, rank after, raw scores on hover, rank-changes filter (Q-084). */
export function RecentGames({ recent, events, me, lang, t }: {
  recent: GameView[];
  events: GameView[];
  me: string;
  lang: string;
  t: RecentGamesText;
}) {
  const [eventsOnly, setEventsOnly] = useState(false);
  const fmt = useLocalFormat(lang);
  const rows = eventsOnly ? events : recent;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">{t.title}</h2>
        <button type="button" aria-pressed={eventsOnly} onClick={() => setEventsOnly(!eventsOnly)}
          className={`h-8 rounded-full border px-3 text-[13px] ${eventsOnly ? "border-accent bg-accent-soft font-semibold text-accent-strong" : "border-line-strong bg-card"}`}>
          {t.eventsOnly} ({events.length})
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line bg-card">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="px-4 py-2 font-semibold">{t.date}</th>
              <th className="px-4 py-2 font-semibold">{t.room}</th>
              <th className="px-4 py-2 font-semibold">{t.place}</th>
              <th className="px-4 py-2 font-semibold">{t.players}</th>
              <th className="px-4 py-2 font-semibold">{t.rankAfter}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-4 text-muted">{t.noEvents}</td></tr>
            )}
            {rows.map((g) => {
              const raw = g.players.every((p) => p.score !== null)
                ? `${t.rawScores}: ${g.players.map((p) => `${p.name} ${p.score!.toLocaleString(lang)}`).join(" · ")}`
                : undefined;
              return (
                <tr key={g.key} className={`border-b border-line align-top last:border-0 ${g.event === "promotion" ? "bg-[#F2F5FD]" : g.event === "demotion" ? "bg-[#FFF6F0]" : ""}`}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted" title={`${t.jst}: ${fmt(g.startedAt, "Asia/Tokyo")}`}>
                    {fmt(g.startedAt)}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{g.room}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex h-7 w-7 items-center justify-center rounded-md font-bold ${placeBadge[g.placement - 1]}`}
                      aria-label={t.placement[String(g.placement) as "1"]}>
                      {g.placement}
                    </span>
                  </td>
                  <td className="px-4 py-2.5" title={raw}>
                    <div className="flex flex-wrap gap-x-3.5 gap-y-1">
                      {g.players.map((p, i) => (
                        <span key={`${p.name}-${i}`} className="whitespace-nowrap">
                          {isTenhouGuest(p.name) ? (
                            <span className="text-muted" title={t.guest}>{p.name}</span>
                          ) : (
                            <Link href={`/${lang}/tenhou/${encodeURIComponent(p.name)}`}
                              className={`text-ink no-underline hover:underline ${p.name === me ? "font-bold" : ""}`}>
                              {p.name}
                            </Link>
                          )}{" "}
                          <span className={`font-display tabular-nums ${p.name === me ? "font-bold" : "font-medium"} ${p.pt >= 0 ? "text-accent-strong" : "text-[#9A3412]"}`}>
                            {signed(p.pt)}
                          </span>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      {g.pending
                        ? <span className="text-muted" title={t.pending}>—</span>
                        : <b className="font-display">{g.rank ?? "—"}</b>}
                      {g.delta !== null && <span className="text-muted tabular-nums">{g.delta > 0 ? `+${g.delta}` : g.delta === 0 ? "±0" : g.delta}</span>}
                    </div>
                    {g.eventLabel && (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${g.event === "promotion" ? "bg-place-1 text-white" : "bg-place-4 text-ink"}`}>
                        {g.eventLabel}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
