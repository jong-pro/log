import { Suspense } from "react";
import Link from "next/link";
import { AuthNav, FollowingNav } from "./auth-nav";
import { AppSwitcher } from "./app-switcher";
import { getDictionary } from "@/app/[lang]/dictionaries";

/**
 * jong.pro strip (D-073): ▾ app switcher · 譜 Logs · ★ Following · Submit logs · user menu (D-069).
 * The navy strip and teal mark are this app's identity; Kai's strip is felt green.
 */
export async function SiteHeader({ lang }: { lang: string }) {
  const dict = await getDictionary();
  return (
    <header className="border-b border-white/10 bg-strip text-strip-ink">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-5 px-6 py-3">
        <div className="flex items-center gap-2.5">
          <AppSwitcher current="logs" lang={lang} label={dict.apps.switch} hereLabel={dict.apps.here} />
          <Link href={`/${lang}`} className="flex items-center gap-2.5 text-strip-ink no-underline">
            <span aria-hidden="true"
              className="grid h-8 w-8 place-items-center rounded-[7px] bg-mark font-kanji text-xl font-semibold text-white">
              譜
            </span>
            <span className="font-display text-[22px] font-bold tracking-tight">{dict.apps.name}</span>
          </Link>
        </div>
        <nav className="ml-auto flex items-center gap-4 text-sm font-medium">
          <Suspense fallback={null}>
            <FollowingNav lang={lang} dict={dict} />
          </Suspense>
          <Link href={`/${lang}/submit`} className="hidden text-strip-ink no-underline hover:underline sm:inline">{dict.nav.submit}</Link>
          <Suspense fallback={<span className="h-9 w-24" />}>
            <AuthNav lang={lang} dict={dict} />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
