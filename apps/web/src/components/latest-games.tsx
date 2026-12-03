"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { isTenhouGuest } from "@/lib/tenhou-guest";
import { useWhen } from "./feed-games";

export interface LatestRow {
  key: string;
  startedAt: string;
  room: string;
  players: { name: string; pt: number; big: { label: string; cls: 1 | 2 | 3 } | null }[]; // finishing order
}

export interface LatestText {
  title: string;
  source: string;
  note: string;
  jst: string;
  guest: string;
  minutesAgo: string;
  justNow: string;
  today: string;
  yesterday: string;
}

const WINDOW = 10;
const START_MS = 1200;
const EVERY_MS = 2000;

const badge: Record<1 | 2 | 3, string> = {
  1: "border-gold-line bg-baiman text-gold-ink",
  2: "border-san-line bg-san text-neg",
  3: "border-[#15171C] bg-[#15171C] text-[#F5C451] dark:border-gold-line",
};
const signed = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));

/**
 * Latest games (D-072): rows come newest first (up to 20). The 10 older ones show at once; then, every 2 s, the
 * next newer game grows in at the top and the oldest slides out of the clipped window, until the 10 newest show.
 * Nothing updates after that. Reduced motion: the 10 newest straight away.
 */
export function LatestGames({ rows, lang, t }: { rows: LatestRow[]; lang: string; t: LatestText }) {
  const extra = Math.max(0, rows.length - WINDOW); // games still to slide in
  const [shown, setShown] = useState(0); // how many of them are in
  const [height, setHeight] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const when = useWhen(lang, t);

  useEffect(() => {
    if (extra === 0) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = setTimeout(() => setShown(extra), 0);
      return () => clearTimeout(id);
    }
    let n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      n += 1;
      setShown(n);
      if (n < extra) timer = setTimeout(step, EVERY_MS);
    };
    timer = setTimeout(step, START_MS);
    return () => clearTimeout(timer);
  }, [extra]);

  // The window is as tall as the 10 rows at the top once they've settled (rows can wrap on narrow screens).
  const measure = useCallback(() => {
    const els = list.current ? [...list.current.children] as HTMLElement[] : [];
    const growing = (el: HTMLElement) =>
      el.getAnimations().some((a) => (a as CSSAnimation).animationName === "ar-row-in" && a.playState === "running");
    const settled = els.filter((el) => !growing(el));
    const top = settled.slice(0, WINDOW);
    if (top.length) setHeight(top.reduce((s, el) => s + el.getBoundingClientRect().height, 0));
  }, []);
  useLayoutEffect(() => {
    measure();
    const id = setTimeout(measure, 700);
    return () => clearTimeout(id);
  }, [shown, measure]);
  useEffect(() => {
    const ro = new ResizeObserver(() => measure());
    if (list.current) ro.observe(list.current.parentElement!);
    return () => ro.disconnect();
  }, [measure]);

  const visible = rows.slice(extra - shown); // newest revealed first, then the older ones (clipped below the window)
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 font-display text-xl font-semibold">{t.title}</h2>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <span className="h-[7px] w-[7px] rounded-full bg-accent" aria-hidden="true" />{t.source}
        </span>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-card transition-[height] duration-300"
        style={height ? { height } : undefined} aria-live="polite">
        <div ref={list}>
          {visible.map((g, i) => (
            <div key={g.key} className={`grid border-b border-line ${i < shown ? "ar-row-in" : ""}`}>
              <div className="min-h-0 overflow-hidden">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-4 py-3 text-[13px] lg:grid-cols-[76px_150px_minmax(0,1fr)] lg:items-center">
                  <span className="whitespace-nowrap text-muted tabular-nums" title={`${t.jst}: ${new Date(g.startedAt).toLocaleString(lang, { timeZone: "Asia/Tokyo" })}`}>
                    {when(g.startedAt)}
                  </span>
                  <span className="whitespace-nowrap">{g.room}</span>
                  <div className="col-span-2 grid grid-cols-2 gap-x-5 gap-y-1 lg:col-span-1 lg:grid-cols-4">
                    {g.players.map((p, j) => (
                      <span key={`${p.name}-${j}`} className="flex flex-wrap items-baseline gap-x-1.5">
                        <span className="font-display text-[11px] text-faint">{j + 1}</span>
                        {isTenhouGuest(p.name)
                          ? <span className="whitespace-nowrap text-muted" title={t.guest}>{p.name}</span>
                          : <Link href={`/${lang}/tenhou/${encodeURIComponent(p.name)}`} className="whitespace-nowrap text-ink no-underline hover:underline">{p.name}</Link>}
                        <span className={`font-display text-xs tabular-nums ${p.pt >= 0 ? "text-accent-strong" : "text-neg"}`}>{signed(p.pt)}</span>
                        {p.big && <span className={`inline-flex h-[18px] items-center rounded-full border px-1.5 text-[10px] font-bold ${badge[p.big.cls]}`}>{p.big.label}</span>}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="m-0 text-xs text-muted">{t.note}</p>
    </section>
  );
}
