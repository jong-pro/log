"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import { FirstLog } from "@/components/welcome/first-log";

/** Paste box for the standalone page; refreshes the server-rendered status list after submitting. */
export function SubmitBox({ t, linkHref }: { t: Dictionary["welcome"]; linkHref?: string }) {
  const router = useRouter();
  return <FirstLog t={t} source="paste" submitLabel={t.submitMore} linkHref={linkHref} onSubmitted={() => router.refresh()} />;
}

/** Re-renders the page every few seconds while some submissions are still being fetched. */
export function RefreshWhilePending({ pending }: { pending: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => router.refresh(), 5000);
    const stop = setTimeout(() => clearInterval(id), 5 * 60 * 1000);
    return () => { clearInterval(id); clearTimeout(stop); };
  }, [pending, router]);
  return null;
}
