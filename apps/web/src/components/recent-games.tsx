"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { isTenhouGuest } from "@/lib/tenhou-guest";

export interface GameView {
  key: string;
  startedAt: string; // ISO
  room: string;
  placement: number;
  players: { name: string; pt: number; score: number | null; big: BigView | null }[]; // finishing order
  pending: boolean; // no dan known yet: log-less game not yet in Tenhou's public results
  rank: string | null; // dan held during the game, e.g. "初段" (D-057)
  delta: number | null; // rank-pt change caused by this result
  log: { kind: "view"; href: string } | { kind: "private" } | { kind: "none"; submitHref?: string };
  event: "promotion" | "demotion" | null;
  eventLabel: string | null; // e.g. "Promoted → 初段"
}

/** A player's big hands in one game (D-064), already rendered in the page language. */
export interface BigView {
  cls: 1 | 2 | 3; // best: baiman, sanbaiman, yakuman
  label: string;
  lines: string[][]; // per hand: hover lines
}

export interface RecentGamesText {
  title: string;
  date: string;
  room: string;
  players: string;
  rankAfter: string;
  eventsOnly: string;
  bigOnly: string;
  noBig: string;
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

export const placeBadge = [
  "bg-place-1 text-white",
  "bg-place-2 text-[#15171C]",
  "bg-place-3 text-[#15171C]",
  "bg-place-4 text-[#15171C]",
];

const iconBox = "inline-flex h-8 w-8 items-center justify-center rounded-lg";

/** Pen and paper: lit when the log can be opened on Tenhou, grey otherwise (D-057). */
export function LogIcon({ log, t }: { log: GameView["log"]; t: RecentGamesText }) {
  const icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <path d="M8 13h5M8 17h7" />
      <path d="M18.4 2.6a2 2 0 0 1 2.8 2.8L13 13.6l-3.6.9.9-3.6z" />
    </svg>
  );
  const grey = `${iconBox} bg-sunken text-faint`;
  if (log.kind === "view") {
    return (
      <a href={log.href} target="_blank" rel="noopener noreferrer" title={t.viewReplay} aria-label={t.viewReplay}
        className={`${iconBox} bg-accent-soft text-accent-strong hover:bg-accent hover:text-on-accent`}>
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

const bigStyle: Record<BigView["cls"], string> = {
  1: "border-gold-line bg-baiman text-gold-ink",
  2: "border-san-line bg-san text-neg",
  3: "border-[#15171C] bg-[#15171C] text-[#F5C451] dark:border-gold-line",
};

/**
 * Best-hand badge; hover, focus or tap shows every big hand. The popover is position: fixed so the table's
 * scroll container doesn't clip it.
 */
export function BigBadge({ big }: { big: BigView }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setAt({ left: Math.max(8, Math.min(r.left, window.innerWidth - 368)), top: r.bottom + 6 });
  };
  const hide = () => setAt(null);
  const text = big.lines.map((l) => l.join("\n")).join("\n\n");
  return (
    <>
      <button ref={ref} type="button" aria-label={`${big.label}. ${text}`} aria-expanded={at !== null}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onClick={() => (at ? hide() : show())}
        className={`inline-flex h-5 items-center justify-self-start rounded-full border px-[7px] text-[11px] font-bold ${bigStyle[big.cls]}`}>
        {big.label}
      </button>
      {at && (
        <div role="tooltip" style={{ left: at.left, top: at.top }}
          className="fixed z-50 flex w-max max-w-[360px] flex-col gap-2 rounded-md bg-ink px-2.5 py-1.5 text-xs leading-relaxed whitespace-normal text-card shadow-lg">
          {big.lines.map((hand, i) => (
            <div key={i}>{hand.map((line, j) => <div key={j} className={j === 0 ? "font-semibold" : ""}>{line}</div>)}</div>
          ))}
        </div>
      )}
    </>
  );
}

export const signed = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));

const noSubscribe = () => () => {};

/** Formats in Japan time on the server and first render, then in the viewer's time zone. */
export function useLocalFormat(lang: string) {
  const tz = useSyncExternalStore(
    noSubscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "Asia/Tokyo",
  );
  return (iso: string, zone = tz) =>
    new Date(iso).toLocaleString(lang, { timeZone: zone, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export type Mark = "me" | "follow" | null;

const markCell: Record<Exclude<Mark, null>, string> = { me: "bg-accent-soft", follow: "bg-gold-soft" };

/** Players in finishing order, 2×2, with ±pt and big-hand badges (D-064). Marked cells get a highlight and a placement-coloured number. */
export function PlayerGrid({ players, mark, lang, t }: {
  players: GameView["players"];
  mark: (name: string) => Mark;
  lang: string;
  t: Pick<RecentGamesText, "guest" | "placement">;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-1">
      {players.map((p, i) => {
        const m = mark(p.name);
        return (
          <div key={`${p.name}-${i}`}
            className={`-mx-1.5 grid grid-cols-[18px_minmax(0,1fr)_52px_84px] items-center gap-1.5 rounded-md px-1.5 py-0.5 whitespace-nowrap ${m ? markCell[m] : ""}`}>
            {m ? (
              <span className={`inline-flex h-[18px] w-[18px] items-center justify-center rounded font-display text-[11px] font-bold ${placeBadge[i]}`}
                aria-label={t.placement[String(i + 1) as "1"]}>
                {i + 1}
              </span>
            ) : (
              <span className="text-center font-display text-[11px] text-faint">{i + 1}</span>
            )}
            {isTenhouGuest(p.name) ? (
              <span className="truncate text-muted" title={t.guest}>{p.name}</span>
            ) : (
              <Link href={`/${lang}/tenhou/${encodeURIComponent(p.name)}`}
                className={`truncate text-ink no-underline hover:underline ${m ? "font-bold" : ""}`}>
                {p.name}
              </Link>
            )}
            <span className={`text-right font-display tabular-nums ${m ? "font-bold" : "font-medium"} ${p.pt >= 0 ? "text-accent-strong" : "text-neg"}`}>
              {signed(p.pt)}
            </span>
            {p.big ? <BigBadge big={p.big} /> : <span />}
          </div>
        );
      })}
    </div>
  );
}

type Filter = "all" | "events" | "big";

/**
 * Recent games: players in finishing order in a 2×2 grid with big-hand badges, dan at the game + pt change,
 * log icon, raw scores on hover, rank-change and big-hand filters (D-055, D-057, D-064).
 */
export function RecentGames({ recent, events, bigs, me, lang, t }: {
  recent: GameView[];
  events: GameView[];
  bigs: GameView[];
  me: string;
  lang: string;
  t: RecentGamesText;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const fmt = useLocalFormat(lang);
  const rows = filter === "events" ? events : filter === "big" ? bigs : recent;
  const chip = (f: Exclude<Filter, "all">, label: string, n: number, dot?: boolean) => (
    <button type="button" aria-pressed={filter === f} onClick={() => setFilter(filter === f ? "all" : f)}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] ${filter === f ? "border-accent bg-accent-soft font-semibold text-accent-strong" : "border-line-strong bg-card"}`}>
      {dot && <span className="h-2 w-2 rounded-full bg-[#F5C451] ring-1 ring-ink" aria-hidden="true" />}
      {label} ({n})
    </button>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">{t.title}</h2>
        <div className="flex flex-wrap gap-2">
          {chip("events", t.eventsOnly, events.length)}
          {chip("big", t.bigOnly, bigs.length, true)}
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line bg-card">
        <table className="w-full min-w-[1040px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="px-4 py-2 font-semibold">{t.date}</th>
              <th className="px-4 py-2 font-semibold">{t.room}</th>
              <th className="px-4 py-2 font-semibold">{t.players}</th>
              <th className="px-4 py-2 font-semibold">{t.rankAfter}</th>
              <th className="px-4 py-2 text-right font-semibold">{t.log}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-4 text-muted">{filter === "big" ? t.noBig : t.noEvents}</td></tr>
            )}
            {rows.map((g) => {
              const raw = g.players.every((p) => p.score !== null)
                ? `${t.rawScores}: ${g.players.map((p) => `${p.name} ${p.score!.toLocaleString(lang)}`).join(" · ")}`
                : undefined;
              return (
                <tr key={g.key} className={`border-b border-line align-top last:border-0 ${g.event === "promotion" ? "bg-promote-soft" : g.event === "demotion" ? "bg-orange-soft" : ""}`}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted" title={`${t.jst}: ${fmt(g.startedAt, "Asia/Tokyo")}`}>
                    {fmt(g.startedAt)}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{g.room}</td>
                  <td className="px-4 py-2.5" title={raw}>
                    <PlayerGrid players={g.players} mark={(n) => (n === me ? "me" : null)} lang={lang} t={t} />
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      {g.pending
                        ? <span className="text-muted" title={t.pending}>—</span>
                        : <b className="font-display">{g.rank ?? "—"}</b>}
                      {g.delta !== null && (
                        <span className={`font-display font-semibold tabular-nums ${g.delta > 0 ? "text-accent-strong" : g.delta < 0 ? "text-neg" : "text-muted"}`}>
                          {g.delta > 0 ? `+${g.delta}` : g.delta === 0 ? "±0" : g.delta}
                        </span>
                      )}
                    </div>
                    {g.eventLabel && (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${g.event === "promotion" ? "bg-place-1 text-white" : "bg-place-4 text-[#15171C]"}`}>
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
