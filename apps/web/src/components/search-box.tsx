"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Suggestion } from "@/app/api/suggest/route";

const LIMIT = 6; // matches SUGGEST_LIMIT in the route
const CJK = /[぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ]/;

export interface SearchBoxText {
  label: string;
  placeholder: string;
  submit: string;
  all: string; // "See all results for “{q}”"
  games: string; // "{n} games"
  lastPlayed: string; // "last played {date}"
}

/** Enough to ask: 2 characters, or 1 Japanese character (one kanji is already specific). */
const ready = (q: string) => q.length >= 2 || (q.length === 1 && CJK.test(q));

/**
 * Player search with prefix suggestions (D-072). Asks /api/suggest 200 ms after typing stops; answers are cached
 * here for the session and at the edge, and a longer query is filtered locally when the shorter one's answer was
 * already complete (fewer than LIMIT results). Combobox keyboard: ↑/↓, Enter, Esc.
 */
export function SearchBox({ lang, t }: { lang: string; t: SearchBoxText }) {
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState("");
  const [answers, setAnswers] = useState<Record<string, Suggestion[]>>({}); // per lowercased query, this session
  const [last, setLast] = useState<Suggestion[]>([]); // newest answer, shown (filtered) while the next one loads
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLFormElement>(null);

  const term = q.trim();
  const key = term.toLowerCase();
  // Exact answer, or a complete answer (fewer than LIMIT) for a shorter prefix, which holds every match for this one.
  const known = (() => {
    if (!ready(term)) return null;
    if (answers[key]) return answers[key];
    for (const [k, v] of Object.entries(answers)) if (key.startsWith(k) && v.length < LIMIT) return v;
    return null;
  })();

  useEffect(() => {
    if (!ready(term) || known) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((list: Suggestion[]) => {
          setAnswers((a) => ({ ...a, [key]: list }));
          setLast(list);
        })
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [term, key, known]);

  useEffect(() => {
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  const shown = ready(term) ? (known ?? last).filter((s) => s.name.toLowerCase().startsWith(key)) : [];
  const visible = open && shown.length > 0;
  const go = (name: string) => router.push(`/${lang}/tenhou/${encodeURIComponent(name)}`);
  const all = () => router.push(`/${lang}/search?q=${encodeURIComponent(term)}`);
  const date = (iso: string) => new Date(iso).toLocaleDateString(lang, { month: "short", day: "numeric", timeZone: "Asia/Tokyo" });

  const onKey = (e: React.KeyboardEvent) => {
    if (!visible) return;
    const n = shown.length + 1; // + "see all"
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % n); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? n - 1 : a - 1)); }
    else if (e.key === "Escape") { setOpen(false); setActive(-1); }
    else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      if (active < shown.length) go(shown[active]!.name);
      else all();
    }
  };

  const bold = (name: string) => (
    <><b className="font-bold">{name.slice(0, term.length)}</b>{name.slice(term.length)}</>
  );

  return (
    <form ref={root} role="search" action={`/${lang}/search`} className="flex flex-col gap-2"
      onSubmit={(e) => { if (!term) e.preventDefault(); }}>
      <label htmlFor={`${id}-q`} className="text-sm font-semibold">{t.label}</label>
      <div className="relative flex gap-2">
        <input id={`${id}-q`} name="q" type="search" required autoComplete="off" spellCheck={false}
          role="combobox" aria-expanded={visible} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={visible && active >= 0 ? `${id}-o${active}` : undefined}
          placeholder={t.placeholder} value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }}
          onFocus={() => setOpen(true)} onKeyDown={onKey}
          className="h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-card px-3.5 text-base sm:text-sm" />
        <button type="submit" className="h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">
          {t.submit}
        </button>
        {visible && (
          <ul id={`${id}-list`} role="listbox"
            className="absolute top-12 right-0 left-0 z-40 m-0 flex list-none flex-col gap-px rounded-xl border border-line bg-card p-1.5 shadow-[0_12px_32px_rgba(0,0,0,.14)] sm:right-[92px]">
            {shown.map((s, i) => (
              <li key={s.name} id={`${id}-o${i}`} role="option" aria-selected={active === i}
                onPointerDown={(e) => { e.preventDefault(); go(s.name); }} onPointerEnter={() => setActive(i)}
                className={`flex h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-sm ${active === i ? "bg-sunken" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/platforms/tenhou.png" alt="Tenhou" width={20} height={20} className="rounded-[5px]" />
                <span className="whitespace-nowrap">{bold(s.name)}</span>
                <span className="ml-auto truncate pl-2 text-xs text-muted">
                  {t.games.replace("{n}", s.games.toLocaleString(lang))} · {t.lastPlayed.replace("{date}", date(s.lastSeen))}
                </span>
              </li>
            ))}
            <li id={`${id}-o${shown.length}`} role="option" aria-selected={active === shown.length}
              onPointerDown={(e) => { e.preventDefault(); all(); }} onPointerEnter={() => setActive(shown.length)}
              className={`flex h-[38px] cursor-pointer items-center rounded-lg px-3 text-[13px] text-muted ${active === shown.length ? "bg-sunken" : ""}`}>
              {t.all.replace("{q}", term)}
            </li>
          </ul>
        )}
      </div>
    </form>
  );
}
