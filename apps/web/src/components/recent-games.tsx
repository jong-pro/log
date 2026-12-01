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
  pending: boolean; // no dan known yet: log-less game not yet in Tenhou's public results
  rank: string | null; // dan held during the game, e.g. "初段" (D-057)
  delta: number | null; // rank-pt change caused by this result
  log: { kind: "view"; href: string } | { kind: "private" } | { kind: "none"; submitHref?: string };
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
  log: string;
  viewReplay: string;
  logPrivate: string;
  noLog: string;
  submitLog: string;
  placement: Record<"1" | "2" | "3" | "4", string>;
}

const placeBadge = [
  "bg-place-1 text-white",
  "bg-place-2 text-ink",
  "bg-place-3 text-ink",
  "bg-place-4 text-ink",
];

const iconBox = "inline-flex h-8 w-8 items-center justify-center rounded-lg";

/** Pen and paper: lit when the log can be opened on Tenhou, grey otherwise (D-057). */
function LogIcon({ log, t }: { log: GameView["log"]; t: RecentGamesText }) {
  const icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <path d="M8 13h5M8 17h7" />
      <path d="M18.4 2.6a2 2 0 0 1 2.8 2.8L13 13.6l-3.6.9.9-3.6z" />
    </svg>
  );
  const grey = `${iconBox} bg-[#F1F1EC] text-[#A3A7AF]`;
  if (log.kind === "view") {
    return (
      <a href={log.href} target="_blank" rel="noopener noreferrer" title={t.viewReplay} aria-label={t.viewReplay}
        className={`${iconBox} bg-accent-soft text-accent-strong hover:bg-accent hover:text-white`}>
        {icon}
      </a>
    );
  }
  if (log.kind === "none" && log.submitHref) {
    return <Link href={log.submitHref} title={t.submitLog} aria-label={t.submitLog} className={`${grey} hover:text-ink`}>{icon}</Link>;
  }
  const label = log.kind === "private" ? t.logPrivate : t.noLog;
  return <span role="img" title={label} aria-label={label} className={grey}>{icon}</span>;
}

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

/** Recent games: players in finishing order, dan at the game + pt change, log icon, raw scores on hover, rank-changes filter (D-055, D-057). */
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
        <table className="w-full min-w-[880px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="px-4 py-2 font-semibold">{t.date}</th>
              <th className="px-4 py-2 font-semibold">{t.room}</th>
              <th className="px-4 py-2 font-semibold">{t.place}</th>
              <th className="px-4 py-2 font-semibold">{t.players}</th>
              <th className="px-4 py-2 font-semibold">{t.rankAfter}</th>
              <th className="px-4 py-2 text-right font-semibold">{t.log}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-4 text-muted">{t.noEvents}</td></tr>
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
                      {g.delta !== null && (
                        <span className={`font-display font-semibold tabular-nums ${g.delta > 0 ? "text-accent-strong" : g.delta < 0 ? "text-[#9A3412]" : "text-muted"}`}>
                          {g.delta > 0 ? `+${g.delta}` : g.delta === 0 ? "±0" : g.delta}
                        </span>
                      )}
                    </div>
                    {g.eventLabel && (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${g.event === "promotion" ? "bg-place-1 text-white" : "bg-place-4 text-ink"}`}>
                        {g.eventLabel}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <LogIcon log={g.log} t={t} />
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
