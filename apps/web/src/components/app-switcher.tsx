"use client";

import { useEffect, useRef, useState } from "react";
import { JONG_APPS, type JongApp } from "@/lib/jong-apps";

/**
 * The ▾ left of the logo (D-073): hover (or focus, or tap) to list the jong.pro apps, each with its kanji,
 * name and one line. The current app is marked; the others link to their sites.
 */
export function AppSwitcher({ current, lang, label, hereLabel }: {
  current: JongApp["id"]; lang: string; label: string; hereLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Touch browsers fire mouseenter/focus right before the click: a click just after opening keeps it open.
  const openedAt = useRef(0);
  // Opened by a click or tap: stays open until a click outside, Escape or ▾ again (mouseleave ignored).
  const pinned = useRef(false);
  const l = lang === "ja" ? "ja" : "en";

  useEffect(() => {
    if (!open) { pinned.current = false; return; }
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const show = () => { clearTimeout(closeTimer.current); if (!open) openedAt.current = Date.now(); setOpen(true); };
  const hide = () => { if (!pinned.current) closeTimer.current = setTimeout(() => setOpen(false), 150); };

  return (
    <div ref={root} className="relative" onMouseEnter={show} onMouseLeave={hide}
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
      onBlur={(e) => { if (!root.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open}
        onClick={() => { const next = open && Date.now() - openedAt.current < 400 ? true : !open; pinned.current = next; setOpen(next); }} onFocus={show}
        className={`-mr-1.5 flex h-8 w-[22px] items-center justify-center rounded-md text-strip-ink/80 hover:bg-white/15 hover:text-strip-ink ${open ? "bg-white/15 text-strip-ink" : ""}`}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div role="menu" aria-label={label}
          className="absolute left-0 top-11 z-50 flex w-[min(380px,calc(100vw-24px))] flex-col gap-0.5 rounded-xl border border-line bg-card p-1.5 text-ink shadow-[0_12px_32px_rgba(0,0,0,.18)]">
          {JONG_APPS.map((a) => {
            const here = a.id === current;
            const body = (
              <>
                <span aria-hidden="true" className={`grid h-[34px] w-[34px] flex-none place-items-center rounded-[7px] font-kanji text-[21px] text-white ${a.markClass}`}>{a.kanji}</span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold">
                    {a.name}{here && <span className="text-xs font-medium text-muted"> · {hereLabel}</span>}
                  </span>
                  <span className="text-[13px] leading-snug text-muted">{a.line[l]}</span>
                </span>
              </>
            );
            const cls = "flex items-start gap-3 rounded-lg px-3 py-2.5 text-ink no-underline";
            return here
              ? <div key={a.id} role="menuitem" aria-current="page" aria-disabled="true" className={`${cls} bg-sunken`}>{body}</div>
              : <a key={a.id} role="menuitem" href={a.url} className={`${cls} hover:bg-sunken`}>{body}</a>;
          })}
          <span className="mt-0.5 border-t border-line-soft px-3 pt-1.5 pb-1 text-xs text-faint">jong.pro</span>
        </div>
      )}
    </div>
  );
}
