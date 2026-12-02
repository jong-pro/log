"use client";

import { useState, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};
const key = (playerId: number) => `ar_claim_dismissed:${playerId}`;

/**
 * "Is this you?" on a player page nobody has verified (D-066). × hides it for that player in this browser.
 * Rendered only after hydration (the dismissal lives in localStorage), so a dismissed banner never flashes.
 */
export function ClaimBanner({ href, playerId, t }: {
  href: string;
  playerId: number;
  t: { title: string; body: string; cta: string; dismiss: string };
}) {
  const stored = useSyncExternalStore(
    noSubscribe,
    () => {
      try {
        return localStorage.getItem(key(playerId)) === "1";
      } catch {
        return false;
      }
    },
    () => null, // server and first render: unknown, render nothing
  );
  const [dismissed, setDismissed] = useState(false);
  if (stored !== false || dismissed) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(key(playerId), "1");
    } catch {
      // private mode: hidden for this visit only
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3.5 rounded-[10px] border border-accent-line bg-accent-wash px-4 py-3.5">
      <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-lg font-bold text-accent-strong">?</span>
      <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <b className="text-[15px]">{t.title}</b>
        <span className="text-[13px] text-muted">{t.body}</span>
      </div>
      <a href={href} className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent no-underline hover:bg-accent-hover hover:text-on-accent">
        {t.cta}
      </a>
      <button type="button" onClick={dismiss} aria-label={t.dismiss} title={t.dismiss}
        className="border-0 bg-transparent p-1 text-lg leading-none text-faint hover:text-ink">×</button>
    </div>
  );
}
