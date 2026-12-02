import { Suspense } from "react";
import Link from "next/link";
import { AuthNav, FollowingNav } from "./auth-nav";
import { LanguageLink } from "./language-link";
import { getDictionary } from "@/app/[lang]/dictionaries";

export async function SiteHeader({ lang }: { lang: string }) {
  const dict = await getDictionary();
  const other = lang === "ja" ? "en" : "ja";
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-5 px-6 py-3.5">
        <Link href={`/${lang}`} className="flex items-center gap-2.5 text-ink no-underline">
          <span
            aria-hidden="true"
            className="flex h-[38px] w-[30px] items-center justify-center rounded-[5px] border-2 border-ink font-bold text-tile"
          >
            中
          </span>
          <span className="font-display text-[22px] font-bold tracking-tight">anyRiichi</span>
        </Link>
        <nav className="ml-auto flex items-center gap-4 text-sm font-medium">
          <span className="hidden text-muted sm:inline">{dict.nav.leaderboards}</span>
          <Suspense fallback={null}>
            <FollowingNav lang={lang} dict={dict} />
          </Suspense>
          <Link href={`/${lang}/submit`} className="hidden text-ink no-underline sm:inline">{dict.nav.submit}</Link>
          <Suspense fallback={<span className="w-[72px]" />}>
            <LanguageLink lang={lang} other={other} label={dict.nav.language} text={other === "ja" ? "日本語" : "English"} />
          </Suspense>
          <Suspense fallback={<span className="w-16" />}>
            <AuthNav lang={lang} dict={dict} />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
