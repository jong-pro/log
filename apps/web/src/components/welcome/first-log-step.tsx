"use client";

import { useRef } from "react";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import { finishOnboarding } from "@/lib/actions/onboarding";
import { FirstLog } from "./first-log";

/** Step 3: submit, then finish onboarding (also reached by "Skip for now"). */
export function FirstLogStep({ lang, t, linkHref }: { lang: string; t: Dictionary["welcome"]; linkHref?: string }) {
  const finish = useRef<HTMLFormElement>(null);
  return (
    <>
      <FirstLog t={t} source="onboarding" submitLabel={t.submit} linkHref={linkHref} onDone={() => finish.current?.requestSubmit()} />
      <form ref={finish} action={finishOnboarding} className="flex justify-start">
        <input type="hidden" name="lang" value={lang} />
        <button className="text-[13px] text-accent">{t.skip}</button>
      </form>
    </>
  );
}
