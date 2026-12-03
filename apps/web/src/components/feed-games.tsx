"use client";

import { useSyncExternalStore } from "react";
import { LogIcon, PlayerGrid, useLocalFormat, type GameView, type RecentGamesText } from "./recent-games";

/** One followed player's result in a feed game. */
export interface FeedWho {
  name: string;
  rank: string | null;
  pending: boolean;
  delta: number | null;
  event: "promotion" | "demotion" | null;
  eventLabel: string | null;
}

export interface FeedView {
  key: string;
  startedAt: string;
  room: string;
  players: GameView["players"];
  followed: string[]; // names
  who: FeedWho[];
  log: GameView["log"];
}

export interface FeedText {
  date: string;
  room: string;
  players: string;
  rank: string;
  log: string;
  minutesAgo: string;
  justNow: string;
  today: string;
  yesterday: string;
}

const subscribeMinute = (cb: () => void) => {
  const id = setInterval(cb, 15_000);
  return () => clearInterval(id);
};
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000; // stable snapshot within a minute

/** Relative for the last hour, "Today/Yesterday, hh:mm", then the date (viewer's zone after hydration, JST before). */
export function useWhen(lang: string, t: Pick<FeedText, "minutesAgo" | "justNow" | "today" | "yesterday">) {
  const fmt = useLocalFormat(lang);
  const now = useSyncExternalStore(subscribeMinute, currentMinute, () => null);
  return (iso: string) => {
    if (now === null) return fmt(iso, "Asia/Tokyo");
    const at = new Date(iso);
    const mins = Math.floor((now - at.getTime()) / 60_000);
    if (mins < 1) return t.justNow;
    if (mins < 60) return t.minutesAgo.replace("{n}", String(mins));
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((day(new Date(now)) - day(at)) / 86_400_000);
    const time = at.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
    if (days === 0) return t.today.replace("{time}", time);
    if (days === 1) return t.yesterday.replace("{time}", time);
    return fmt(iso);
  };
}

const deltaText = (d: number) => (d > 0 ? `+${d}` : d === 0 ? "±0" : String(d));

/** The Following feed (D-068): one row per game, followed players' cells highlighted in gold. */
export function FeedGames({ rows, lang, t, gt, empty }: {
  rows: FeedView[];
  lang: string;
  t: FeedText;
  gt: RecentGamesText;
  empty: string;
}) {
  const when = useWhen(lang, t);
  const fmt = useLocalFormat(lang);
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-card">
      <table className="w-full min-w-[1040px] text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-b border-line">
            <th className="px-4 py-2 font-semibold">{t.date}</th>
            <th className="px-4 py-2 font-semibold">{t.room}</th>
            <th className="px-4 py-2 font-semibold">{t.players}</th>
            <th className="px-4 py-2 font-semibold">{t.rank}</th>
            <th className="px-4 py-2 text-right font-semibold">{t.log}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-4 text-muted">{empty}</td></tr>}
          {rows.map((g) => {
            const mine = new Set(g.followed);
            return (
              <tr key={g.key} className="border-b border-line align-top last:border-0">
                <td className="px-4 py-2.5 whitespace-nowrap text-muted" title={`${gt.jst}: ${fmt(g.startedAt, "Asia/Tokyo")}`}>
                  {when(g.startedAt)}
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">{g.room}</td>
                <td className="px-4 py-2.5">
                  <PlayerGrid players={g.players} mark={(n) => (mine.has(n) ? "follow" : null)} lang={lang} t={gt} />
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-col gap-1.5">
                    {g.who.map((w) => (
                      <div key={w.name} className="flex flex-col items-start gap-1">
                        <span className="flex items-baseline gap-1.5 whitespace-nowrap">
                          {g.who.length > 1 && <b className="max-w-[110px] truncate font-display">{w.name}</b>}
                          {w.pending ? <span className="text-muted" title={gt.pending}>—</span> : <b className="font-display">{w.rank ?? "—"}</b>}
                          {w.delta !== null && (
                            <span className={`font-display font-semibold tabular-nums ${w.delta > 0 ? "text-accent-strong" : w.delta < 0 ? "text-neg" : "text-muted"}`}>
                              {deltaText(w.delta)}
                            </span>
                          )}
                        </span>
                        {w.eventLabel && (
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${w.event === "promotion" ? "bg-place-1 text-white" : "bg-place-4 text-[#15171C]"}`}>
                            {w.eventLabel}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-2.5 text-right"><LogIcon log={g.log} t={gt} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
