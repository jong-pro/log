"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ThemeChoice } from "@/lib/theme";
import { ChevronIcon, DoorIcon, GearIcon, GlobeIcon, MonitorIcon, MoonIcon, StarIcon, SunIcon, UploadIcon, UserIcon } from "./icons";

export interface MenuText {
  open: string;
  prefs: string;
  myPage: string;
  chooseHandle: string;
  settings: string;
  language: string;
  theme: string;
  system: string;
  light: string;
  dark: string;
  signOut: string;
  following: string;
  submit: string;
}

const item = "flex h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-ink no-underline hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none [&>svg]:shrink-0 [&>svg]:text-muted";
const seg = "inline-flex h-[26px] min-w-[30px] items-center justify-center px-2 text-xs";

/** Same page in the other language: swaps the leading locale segment and keeps the query. */
function useLanguageHref(lang: string) {
  const pathname = usePathname() ?? `/${lang}`;
  const query = useSearchParams()?.toString();
  return (to: string) => `/${to}${pathname.replace(new RegExp(`^/${lang}(?=/|$)`), "")}${query ? `?${query}` : ""}`;
}

const subscribeTheme = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme-choice"] });
  return () => o.disconnect();
};
const themeChoice = () => (document.documentElement.dataset.themeChoice as ThemeChoice | undefined) ?? "system";

function LanguageRow({ lang, t }: { lang: string; t: MenuText }) {
  const href = useLanguageHref(lang);
  return (
    <div className={`${item} hover:bg-transparent`}>
      <GlobeIcon />{t.language}
      <span role="group" aria-label={t.language} className="ml-auto inline-flex overflow-hidden rounded-[7px] border border-line-strong">
        {(["en", "ja"] as const).map((l) => (
          <Link key={l} href={href(l)} hrefLang={l} aria-current={l === lang ? "true" : undefined}
            className={`${seg} no-underline ${l === lang ? "bg-ink font-semibold text-card" : "text-muted hover:text-ink"}`}>
            {l === "en" ? "EN" : "日本語"}
          </Link>
        ))}
      </span>
    </div>
  );
}

function ThemeRow({ t }: { t: MenuText }) {
  const choice = useSyncExternalStore(subscribeTheme, themeChoice, () => "system" as ThemeChoice);
  const opts: [ThemeChoice, string, ReactNode][] = [["system", t.system, <MonitorIcon key="s" />], ["light", t.light, <SunIcon key="l" />], ["dark", t.dark, <MoonIcon key="d" />]];
  return (
    <div className={`${item} hover:bg-transparent`}>
      <MoonIcon />{t.theme}
      <span role="group" aria-label={t.theme} className="ml-auto inline-flex overflow-hidden rounded-[7px] border border-line-strong">
        {opts.map(([c, label, icon]) => (
          <button key={c} type="button" title={label} aria-label={label} aria-pressed={choice === c}
            onClick={() => window.__arSetTheme?.(c)}
            className={`${seg} [&>svg]:h-3.5 [&>svg]:w-3.5 ${choice === c ? "bg-ink text-card" : "text-muted hover:text-ink"}`}>
            {icon}
          </button>
        ))}
      </span>
    </div>
  );
}

/** Dropdown shell: opens on click/Enter/Space, closes on Esc, outside click or navigation; arrow keys move focus. */
function Dropdown({ button, label, children, wide }: { button: ReactNode; label: string; children: ReactNode; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const [at, setAt] = useState(pathname);
  if (at !== pathname) { setAt(pathname); setOpen(false); } // close after navigating
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const focusables = () => [...(menu.current?.querySelectorAll<HTMLElement>("a, button") ?? [])];
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { setOpen(false); root.current?.querySelector<HTMLElement>("button")?.focus(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const els = focusables();
    const i = els.indexOf(document.activeElement as HTMLElement);
    els[(i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length]?.focus();
  };
  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-9 items-center gap-2 rounded-full border bg-card text-sm font-semibold text-ink ${open ? "border-accent ring-[3px] ring-accent-soft" : "border-line-strong hover:border-faint"}`}>
        {button}
      </button>
      {open && (
        <div ref={menu} role="menu" aria-label={label}
          className={`absolute right-0 top-11 z-50 flex ${wide ? "w-[260px]" : "w-[240px]"} flex-col gap-0.5 rounded-xl border border-line bg-card p-1.5 shadow-[0_12px_32px_rgba(0,0,0,.18)]`}>
          {children}
        </div>
      )}
    </div>
  );
}

const Sep = () => <div className="mx-1.5 my-1 h-px bg-line" />;

/** Signed in: @handle pill → My page, Settings, Language, Theme, Sign out (D-069). */
export function UserMenu({ lang, handle, account, myPageHref, signOut, t }: {
  lang: string;
  handle: string | null;
  account: string | null; // main platform account, e.g. "Tenhou · 羅波港真修"
  myPageHref: string;
  signOut: (form: FormData) => Promise<void>;
  t: MenuText;
}) {
  const name = handle ? `@${handle}` : t.chooseHandle;
  return (
    <Dropdown label={t.open} wide button={
      <>
        <span className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft font-display text-[13px] font-bold text-accent-strong" aria-hidden="true">
          {(handle ?? "?").slice(0, 1).toUpperCase()}
        </span>
        <span className="max-w-[160px] truncate">{name}</span>
        <span className="mr-2.5 text-muted"><ChevronIcon /></span>
      </>
    }>
      <div className="flex flex-col gap-px px-2.5 pt-2 pb-1.5">
        <b className="truncate text-sm">{name}</b>
        {account && <span className="truncate text-xs text-muted">{account}</span>}
      </div>
      <Sep />
      <Link href={`/${lang}/following`} role="menuitem" className={`${item} sm:hidden`}><StarIcon />{t.following}</Link>
      <Link href={`/${lang}/submit`} role="menuitem" className={`${item} sm:hidden`}><UploadIcon />{t.submit}</Link>
      <Link href={myPageHref} role="menuitem" className={item}><UserIcon />{handle ? t.myPage : t.chooseHandle}</Link>
      <Link href={`/${lang}/settings`} role="menuitem" className={item}><GearIcon />{t.settings}</Link>
      <LanguageRow lang={lang} t={t} />
      <ThemeRow t={t} />
      <Sep />
      <form action={signOut}>
        <input type="hidden" name="lang" value={lang} />
        <button role="menuitem" className={item}><DoorIcon />{t.signOut}</button>
      </form>
    </Dropdown>
  );
}

/** Signed out: 🌐 → Language, Theme. */
export function GuestMenu({ lang, t }: { lang: string; t: MenuText }) {
  return (
    <Dropdown label={t.prefs} button={<span className="flex items-center gap-1.5 px-2.5 text-muted"><GlobeIcon /><ChevronIcon /></span>}>
      <Link href={`/${lang}/submit`} role="menuitem" className={`${item} sm:hidden`}><UploadIcon />{t.submit}</Link>
      <LanguageRow lang={lang} t={t} />
      <ThemeRow t={t} />
    </Dropdown>
  );
}
