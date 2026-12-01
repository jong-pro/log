"use client";

import { useActionState, useEffect, useState } from "react";
import { checkHandle, type HandleStatus } from "@/lib/actions/handle";
import { HANDLE_RE } from "@/lib/handle";
import { Notice, primaryButton } from "@/components/auth/ui";

export interface HandleText {
  label: string;
  rules: string;
  status: Record<Exclude<HandleStatus, "ok">, string> & { ok: string; checking: string };
  saved?: string;
}

/** @handle input with a live availability check; submits to the given server action. */
export function HandleField({ lang, initial, current, action, submitLabel, t, nextHref }: {
  lang: string;
  /** After a successful save, load this page in full (onboarding), so the shared header picks up the handle. */
  nextHref?: string;
  initial: string;
  current?: string | null; // the user's existing handle (counts as available)
  action: (prev: HandleStatus | null, form: FormData) => Promise<HandleStatus>;
  submitLabel: string;
  t: HandleText;
}) {
  const [value, setValue] = useState(initial);
  const [live, setLive] = useState<HandleStatus | "checking" | null>(null);
  const [result, formAction, pending] = useActionState(action, null);
  useEffect(() => {
    if (result === "ok" && nextHref) window.location.assign(nextHref);
  }, [result, nextHref]);
  useEffect(() => {
    if (!value || value === current) return;
    if (!HANDLE_RE.test(value)) return;
    let stale = false;
    const h = setTimeout(() => {
      setLive("checking");
      checkHandle(value).then((s) => { if (!stale) setLive(s); }, () => { if (!stale) setLive("error"); });
    }, 300);
    return () => { stale = true; clearTimeout(h); };
  }, [value, current]);
  const shown: HandleStatus | "checking" | null =
    !value ? null : !HANDLE_RE.test(value) ? "invalid" : value === current ? null : live;
  const ok = HANDLE_RE.test(value) && (value === current || shown === "ok");
  const color = shown === "ok" ? "text-accent-strong" : shown === "checking" ? "text-muted" : "text-[#9A3412]";
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="lang" value={lang} />
      <label htmlFor="handle" className="text-sm font-semibold">{t.label}</label>
      <div className={`flex h-11 items-center gap-0.5 rounded-lg border bg-card px-3 ${shown && shown !== "ok" && shown !== "checking" ? "border-[#E8590C]" : shown === "ok" ? "border-accent" : "border-line-strong"}`}>
        <span className="text-muted">@</span>
        <input id="handle" name="handle" value={value} onChange={(e) => { setValue(e.target.value.trim()); setLive(null); }}
          autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={15} aria-describedby="handle-rules handle-state"
          className="h-10 min-w-0 flex-1 border-0 bg-transparent text-[15px] outline-none" />
        <span id="handle-state" aria-live="polite" className={`text-xs font-semibold ${color}`}>{shown ? t.status[shown] : ""}</span>
      </div>
      <span id="handle-rules" className="text-xs text-muted">{t.rules}</span>
      {result && result !== "ok" && <Notice tone="error">{t.status[result]}</Notice>}
      {result === "ok" && t.saved && !nextHref && <Notice tone="ok">{t.saved}</Notice>}
      <button className={`${primaryButton} self-end disabled:cursor-not-allowed disabled:opacity-50`} disabled={!ok || pending || value === current || (result === "ok" && !!nextHref)}>
        {submitLabel}
      </button>
    </form>
  );
}
