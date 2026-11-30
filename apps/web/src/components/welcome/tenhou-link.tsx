"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import {
  claimTenhouName,
  searchPlayers,
  startTenhouIdVerification,
  tenhouIdVerificationStatus,
} from "@/lib/actions/onboarding";
import type { PlayerSummary } from "@/lib/tenhou-data";
import { Notice, inputClass, primaryButton } from "@/components/auth/ui";

type T = Dictionary["welcome"];

export function TenhouLink({ lang, t, current }: {
  lang: string;
  t: T;
  current: { name: string; status: string } | null;
}) {
  const [mode, setMode] = useState<"id" | "search">("id");
  const [linked, setLinked] = useState(current);
  return (
    <div className="flex flex-col gap-2.5 rounded-[10px] border border-accent bg-[#F3FAF8] p-3.5">
      <div className="flex items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/platforms/tenhou.png" alt="" className="h-8 w-8 rounded-lg" />
        <b className="flex-1 text-[15px]">{t.tenhou}</b>
        {mode === "id" ? (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-strong">{t.recommended}</span>
        ) : null}
      </div>
      {linked?.status === "verified" ? (
        <Notice tone="ok">{t.verified.replace("{name}", linked.name)}</Notice>
      ) : mode === "id" ? (
        <IdForm t={t} onVerified={(name) => setLinked({ name, status: "verified" })} onSearch={() => setMode("search")} />
      ) : (
        <NameSearch lang={lang} t={t} linked={linked} onLinked={(name) => setLinked({ name, status: "unverified" })}
          onUseId={() => setMode("id")} />
      )}
    </div>
  );
}

function IdForm({ t, onVerified, onSearch }: { t: T; onVerified: (name: string) => void; onSearch: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const poll = (requestId: number, tries: number) => {
    timer.current = setTimeout(async () => {
      const s = await tenhouIdVerificationStatus(requestId);
      if (s?.status === "verified" && s.name) {
        setWaiting(false);
        onVerified(s.name);
      } else if (s?.status === "failed") {
        setWaiting(false);
        setError(s.error ?? "generic");
      } else if (tries > 40) {
        setWaiting(false);
        setError("unavailable");
      } else poll(requestId, tries + 1);
    }, 1500);
  };

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        const input = e.currentTarget.elements.namedItem("tenhou_id") as HTMLInputElement;
        const id = input.value;
        input.value = ""; // don't keep the credential in the page
        setError(null);
        start(async () => {
          const r = await startTenhouIdVerification(id);
          if (r.error || !r.requestId) return setError(r.error ?? "generic");
          setWaiting(true);
          poll(r.requestId, 0);
        });
      }}
    >
      <span className="text-[13px]">{t.idIntro}</span>
      <div className="flex gap-2">
        <input name="tenhou_id" aria-label={t.idLabel} placeholder={t.idPlaceholder} autoComplete="off" spellCheck={false}
          required className={`${inputClass} min-w-0 flex-1 font-mono`} />
        <button className={primaryButton} disabled={pending || waiting}>{t.verify}</button>
      </div>
      {waiting ? <Notice tone="info">{t.verifying}</Notice> : null}
      {error ? <Notice tone="error">{t.idErrors[error as keyof T["idErrors"]] ?? t.idErrors.generic}</Notice> : null}
      <span className="text-xs text-muted">{t.idNote}</span>
      <button type="button" onClick={onSearch} className="self-start text-xs text-muted underline">{t.searchInstead}</button>
    </form>
  );
}

function NameSearch({ lang, t, linked, onLinked, onUseId }: {
  lang: string;
  t: T;
  linked: { name: string; status: string } | null;
  onLinked: (name: string) => void;
  onUseId: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PlayerSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    const term = q.trim();
    const h = setTimeout(() => {
      if (!term) return setResults([]);
      searchPlayers(term).then(setResults, () => setResults([]));
    }, 250);
    return () => clearTimeout(h);
  }, [q]);

  const pick = (name: string) =>
    start(async () => {
      setError(null);
      const r = await claimTenhouName(name);
      if (r.error) setError(r.error);
      else onLinked(name);
    });

  return (
    <div className="flex flex-col gap-2.5">
      <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t.nameLabel} placeholder={t.nameLabel}
        className={inputClass}
        onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) { e.preventDefault(); pick(q.trim()); } }} />
      {results.length > 0 ? (
        <ul role="listbox" aria-label={t.nameLabel} className="m-0 flex list-none flex-col overflow-hidden rounded-lg border border-line bg-card p-0">
          {results.slice(0, 6).map((p, i) => {
            const selected = linked?.name === p.display_name;
            return (
              <li key={p.id} role="option" aria-selected={selected}>
                <button type="button" disabled={pending} onClick={() => pick(p.display_name)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left ${i ? "border-t border-line" : ""} ${selected ? "bg-accent-soft" : "hover:bg-ground"}`}>
                  <span className="flex-1">
                    <b className="text-sm">{p.display_name}</b>
                    <br />
                    <span className="text-xs text-muted">
                      {t.lastPlayed.replace("{date}", new Date(p.last_seen_at).toLocaleDateString(lang, { timeZone: "Asia/Tokyo", month: "short", day: "numeric" }))}
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-accent-strong">{selected ? `${t.thisIsMe} ✓` : t.thisIsMe}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {q.trim() && !results.some((p) => p.display_name === q.trim()) ? (
        <button type="button" disabled={pending} onClick={() => pick(q.trim())} className="self-start text-[13px] font-semibold text-accent">
          {t.useTyped.replace("{name}", q.trim())}
        </button>
      ) : null}
      {error ? <Notice tone="error">{t.idErrors[error as keyof T["idErrors"]] ?? t.idErrors.generic}</Notice> : null}
      {linked && linked.status !== "verified" ? (
        <Notice tone="warn">
          {t.linked.replace("{name}", linked.name)} {t.unverified}{" "}
          <button type="button" onClick={onUseId} className="font-semibold underline">{t.useIdInstead}</button>
        </Notice>
      ) : (
        <span className="text-xs text-muted">{t.notListed}</span>
      )}
      <button type="button" onClick={onUseId} className="self-start text-xs text-muted underline">{t.useIdInstead}</button>
    </div>
  );
}
