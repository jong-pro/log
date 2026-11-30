"use client";

import { useActionState, useState } from "react";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import {
  requestPasswordReset,
  signInWithPassword,
  signInWithProvider,
  signUp,
  type FormState,
} from "@/lib/actions/auth";
import { Card, Notice, inputClass, primaryButton } from "./ui";

type Mode = "signin" | "signup" | "reset";

export function SignInForm({ lang, next, initialMode, initialError, t }: {
  lang: string;
  next: string;
  initialMode: Mode;
  initialError: string | null;
  t: Dictionary["auth"];
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const action = mode === "signin" ? signInWithPassword : mode === "signup" ? signUp : requestPasswordReset;
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const err = state.error ?? (initialError && mode === initialMode ? initialError : null);
  const tab = (m: Mode) =>
    `h-9 flex-1 rounded-lg text-[13px] font-semibold ${m === mode ? "bg-card text-ink shadow-sm" : "text-muted"}`;

  if (mode === "reset") {
    return (
      <Card>
        <div>
          <h1 className="mb-1 font-display text-2xl font-bold">{t.resetTitle}</h1>
          <p className="m-0 text-sm text-muted">{t.resetIntro}</p>
        </div>
        {state.sent === "reset" ? <Notice tone="info">{t.sentReset}</Notice> : null}
        {err ? <Notice tone="error">{t.errors[err as keyof typeof t.errors] ?? t.errors.generic}</Notice> : null}
        <form action={formAction} className="flex flex-col gap-3.5">
          <input type="hidden" name="lang" value={lang} />
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
            {t.email}
            <input className={inputClass} type="email" name="email" autoComplete="email" required />
          </label>
          <button className={primaryButton} disabled={pending}>{t.resetSubmit}</button>
        </form>
        <button type="button" onClick={() => setMode("signin")} className="self-center text-[13px] text-accent">
          {t.backToSignIn}
        </button>
      </Card>
    );
  }

  return (
    <Card>
      <div>
        <h1 className="mb-1 font-display text-2xl font-bold">{mode === "signup" ? t.signUpTitle : t.signInTitle}</h1>
        <p className="m-0 text-sm text-muted">{t.intro}</p>
      </div>
      <div role="tablist" className="flex gap-1 rounded-[10px] bg-[#F1F1EC] p-1">
        <button type="button" role="tab" aria-selected={mode === "signin"} className={tab("signin")} onClick={() => setMode("signin")}>
          {t.tabSignIn}
        </button>
        <button type="button" role="tab" aria-selected={mode === "signup"} className={tab("signup")} onClick={() => setMode("signup")}>
          {t.tabSignUp}
        </button>
      </div>
      <form action={signInWithProvider} className="flex flex-col gap-2.5">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="next" value={next} />
        <button name="provider" value="google"
          className="flex h-11 items-center justify-center gap-2.5 rounded-lg border border-line-strong bg-card text-sm font-semibold hover:bg-ground">
          <GoogleMark /> {t.google}
        </button>
        <button name="provider" value="discord"
          className="flex h-11 items-center justify-center gap-2.5 rounded-lg bg-[#5865F2] text-sm font-semibold text-white hover:bg-[#4752C4]">
          <DiscordMark /> {t.discord}
        </button>
      </form>
      <div className="flex items-center gap-2.5 text-xs text-muted">
        <span className="h-px flex-1 bg-line" />{t.orEmail}<span className="h-px flex-1 bg-line" />
      </div>
      {state.sent === "confirm" ? <Notice tone="info">{t.sentConfirm}</Notice> : null}
      {err ? <Notice tone="error">{t.errors[err as keyof typeof t.errors] ?? t.errors.generic}</Notice> : null}
      <form action={formAction} className="flex flex-col gap-3.5">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="next" value={next} />
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
          {t.email}
          <input className={inputClass} type="email" name="email" autoComplete="email" required />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
          {t.password}
          <input className={inputClass} type="password" name="password" minLength={mode === "signup" ? 8 : undefined}
            autoComplete={mode === "signup" ? "new-password" : "current-password"} required />
        </label>
        {mode === "signup" ? <span className="text-xs text-muted">{t.passwordHint}</span> : null}
        <button className={primaryButton} disabled={pending}>{mode === "signup" ? t.submitSignUp : t.submitSignIn}</button>
        {mode === "signin" ? (
          <button type="button" onClick={() => setMode("reset")} className="self-center text-[13px] text-accent">{t.forgot}</button>
        ) : null}
      </form>
    </Card>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function DiscordMark() {
  return (
    <svg aria-hidden="true" width="20" height="16" viewBox="0 0 71 55" fill="currentColor">
      <path d="M60.1 4.9A58.5 58.5 0 0 0 45.6.4a40 40 0 0 0-1.9 3.8 54 54 0 0 0-16.2 0A40 40 0 0 0 25.6.4 58.4 58.4 0 0 0 11 4.9C1.6 18.7-.9 32.2.3 45.5a58.9 58.9 0 0 0 18 9.1 43.7 43.7 0 0 0 3.8-6.2 38.3 38.3 0 0 1-6-2.9l1.5-1.1a42 42 0 0 0 36 0l1.5 1.1a38 38 0 0 1-6 2.9 43.4 43.4 0 0 0 3.8 6.2 58.7 58.7 0 0 0 18-9.1c1.5-15.4-2.5-28.8-10.8-40.6zM23.7 37.3c-3.5 0-6.4-3.2-6.4-7.2s2.8-7.2 6.4-7.2 6.5 3.3 6.4 7.2c0 4-2.8 7.2-6.4 7.2zm23.6 0c-3.5 0-6.4-3.2-6.4-7.2s2.8-7.2 6.4-7.2 6.5 3.3 6.4 7.2c0 4-2.8 7.2-6.4 7.2z" />
    </svg>
  );
}
