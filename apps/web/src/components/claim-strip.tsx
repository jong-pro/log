"use client";

import { useState } from "react";
import { clearClaimIntentCookie } from "@/lib/claim-intent";

/** Sign-up context: "Create an account to claim X", with "Not now" to forget the intent (D-066). */
export function ClaimStrip({ text, notNow }: { text: string; notNow: string }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-accent-line bg-accent-wash px-3 py-2.5 text-[13px]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/platforms/tenhou.png" alt="" className="h-[22px] w-[22px] rounded-[5px]" />
      <span className="flex-1">{text}</span>
      <button type="button" className="border-0 bg-transparent p-0 text-xs text-muted underline"
        onClick={() => { clearClaimIntentCookie(); setHidden(true); }}>
        {notNow}
      </button>
    </div>
  );
}
