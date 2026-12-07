"use client";

import { useMemo, useState, useTransition } from "react";
import { parseLogRefs } from "@anyriichi/shared";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import { submitLogs, type SubmitResult } from "@/lib/actions/onboarding";
import Link from "next/link";
import { Notice, inputClass, primaryButton } from "@/components/auth/ui";

type T = Dictionary["welcome"];

function preview(text: string): SubmitResult["rows"] {
  return parseLogRefs(text).map(({ line, result }, i) => {
    if (i >= 1000) return { line, id: null, status: "tooMany" }; // same cap as submitLogs
    if (!result) return { line, id: null, status: "notALog" };
    if ("error" in result) return { line, id: null, status: "anonymousShare" };
    if (result.platform === "majsoul") return { line, id: result.uuid, status: "majsoulLater" };
    return { line, id: result.id, status: result.ranked ? "ready" : "notRanked" };
  });
}

const ok = new Set(["ready", "queued", "duplicate"]);

/** Paste box with live detection (shared detector) and per-line status after submitting. */
export function FirstLog({ t, onDone, onSubmitted, submitLabel, source, linkHref }: {
  t: T;
  /** Set when the user has no linked Tenhou name: the box is locked and links here (D-060). */
  linkHref?: string;
  onDone?: () => void;
  onSubmitted?: () => void;
  submitLabel: string;
  source: "paste" | "onboarding";
}) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [pending, start] = useTransition();
  const rows = useMemo(() => result?.rows ?? preview(text), [result, text]);
  const ready = rows.filter((r) => r.status === "ready").length;

  const locked = !!linkHref;
  return (
    <div className="flex flex-col gap-3.5">
      {locked && (
        <Notice tone="warn">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span aria-hidden="true">🔒</span>
            <span className="flex-1">{t.linkFirst}</span>
            <Link href={linkHref} className="font-semibold">{t.linkFirstCta}</Link>
          </span>
        </Notice>
      )}
      <label htmlFor="logs" className={`text-sm font-semibold ${locked ? "text-muted" : ""}`}>{t.logsLabel}</label>
      <textarea id="logs" rows={3} value={text} disabled={locked} placeholder={locked ? t.logsLocked : undefined}
        aria-describedby={locked ? "logs-locked" : undefined}
        onChange={(e) => { setText(e.target.value); setResult(null); }}
        className={`${inputClass} h-auto py-3 font-mono text-[13px] leading-relaxed disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted`} />
      {locked && <span id="logs-locked" className="sr-only">{t.logsLocked}</span>}
      {rows.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="p-2 font-semibold">{t.colLog}</th>
                <th className="p-2 font-semibold">{t.colStatus}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-line-soft">
                  <td className="max-w-[280px] truncate p-2 font-mono text-xs">{r.id ?? r.line}</td>
                  <td className="p-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${ok.has(r.status) ? "bg-accent-soft text-accent-strong" : "bg-orange-soft text-neg"}`}>
                      {t.status[r.status as keyof T["status"]] ?? r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <details className="text-[13px] text-muted">
        <summary className="cursor-pointer font-semibold text-accent">{t.where}</summary>
        <p className="mt-2 mb-0">{t.whereText}</p>
      </details>
      {result && onDone ? (
        <button type="button" className={primaryButton} onClick={onDone}>{t.goToPage}</button>
      ) : (
        <button type="button" className={`${primaryButton} disabled:cursor-not-allowed disabled:opacity-50`} disabled={locked || pending || ready === 0}
          title={locked ? t.logsLocked : undefined}
          onClick={() => start(async () => { setResult(await submitLogs(text, source)); onSubmitted?.(); })}>
          {submitLabel}
        </button>
      )}
    </div>
  );
}
