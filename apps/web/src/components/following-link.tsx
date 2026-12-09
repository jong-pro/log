"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** "★ Following" in the header (D-068), underlined on the feed page. */
export function FollowingLink({ lang, label }: { lang: string; label: string }) {
  const href = `/${lang}/following`;
  const here = usePathname() === href;
  return (
    <Link href={href} aria-current={here ? "page" : undefined}
      className={`hidden text-strip-ink no-underline hover:underline sm:inline ${here ? "font-bold shadow-[inset_0_-2px_0_var(--color-strip-ink)]" : ""}`}>
      ★ {label}
    </Link>
  );
}
