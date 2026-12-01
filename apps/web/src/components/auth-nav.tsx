import Link from "next/link";
import { getAccount } from "@/lib/account";
import { signOut } from "@/lib/actions/auth";
import type { Dictionary } from "@/app/[lang]/dictionaries";

/** Header sign-in state. Reads cookies: render inside <Suspense>. */
export async function AuthNav({ lang, dict }: { lang: string; dict: Dictionary }) {
  const account = await getAccount();
  if (!account) {
    return (
      <Link href={`/${lang}/signin`} className="rounded-md bg-accent px-3 py-1.5 font-semibold text-white no-underline hover:bg-accent-strong">
        {dict.nav.signIn}
      </Link>
    );
  }
  return (
    <form action={signOut} className="flex items-center gap-3">
      <input type="hidden" name="lang" value={lang} />
      {account.tenhou ? (
        <Link href={`/${lang}/tenhou/${encodeURIComponent(account.tenhou.name)}`} className="text-ink no-underline">
          {account.tenhou.name}
        </Link>
      ) : (
        <span className="max-w-[160px] truncate text-muted">{account.email}</span>
      )}
      <Link href={`/${lang}/settings`} className="text-ink no-underline">{dict.nav.settings}</Link>
      <button className="rounded-md border border-line-strong px-2.5 py-1.5 text-ink hover:bg-ground">{dict.auth.signOut}</button>
    </form>
  );
}
