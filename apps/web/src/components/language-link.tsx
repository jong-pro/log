"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** Same page in the other language: swaps the leading locale segment and keeps the query. */
export function LanguageLink({ lang, other, label, text }: { lang: string; other: string; label: string; text: string }) {
  const pathname = usePathname() ?? `/${lang}`;
  const query = useSearchParams()?.toString();
  const rest = pathname.replace(new RegExp(`^/${lang}(?=/|$)`), "");
  const href = `/${other}${rest}${query ? `?${query}` : ""}`;
  return (
    <Link href={href} aria-label={label} className="rounded-md border border-line-strong px-2.5 py-1.5 text-ink no-underline">
      {text}
    </Link>
  );
}
