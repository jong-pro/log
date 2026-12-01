"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/** Sends a signed-in user without a handle to the handle step once (D-062), except from onboarding/auth pages. */
export function HandleGate({ lang }: { lang: string }) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  useEffect(() => {
    if (!/\/(welcome|signin|auth|account)(\/|$)/.test(pathname)) router.replace(`/${lang}/welcome/handle`);
  }, [pathname, lang, router]);
  return null;
}
