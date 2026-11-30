"use client";

import { useActionState } from "react";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import { updatePassword, type FormState } from "@/lib/actions/auth";
import { Card, Notice, inputClass, primaryButton } from "./ui";

export function NewPasswordForm({ lang, t }: { lang: string; t: Dictionary["auth"] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updatePassword, {});
  return (
    <Card>
      <h1 className="m-0 font-display text-2xl font-bold">{t.newPasswordTitle}</h1>
      {state.error ? <Notice tone="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.generic}</Notice> : null}
      <form action={action} className="flex flex-col gap-3.5">
        <input type="hidden" name="lang" value={lang} />
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
          {t.password}
          <input className={inputClass} type="password" name="password" minLength={8} autoComplete="new-password" required />
        </label>
        <span className="text-xs text-muted">{t.passwordHint}</span>
        <button className={primaryButton} disabled={pending}>{t.newPasswordSubmit}</button>
      </form>
    </Card>
  );
}
