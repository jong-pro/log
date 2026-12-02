import Link from "next/link";
import { getAccount } from "@/lib/account";
import { signOut } from "@/lib/actions/auth";
import { handlePath } from "@/lib/handle";
import { HandleGate } from "./handle-gate";
import { FollowingLink } from "./following-link";
import type { Dictionary } from "@/app/[lang]/dictionaries";

/** Header sign-in state: @handle (links to /@handle), Settings, Sign out. Reads cookies: render inside <Suspense>. */
export async function AuthNav({ lang, dict }: { lang: string; dict: Dictionary }) {
  const account = await getAccount();
  if (!account) {
    return (
      <Link href={`/${lang}/signin`} className="rounded-md bg-accent px-3 py-1.5 font-semibold text-white no-underline hover:bg-accent-strong">
        {dict.nav.signIn}
      </Link>
    );
  }
  const handle = account.profile?.handle;
  return (
    <form action={signOut} className="flex items-center gap-4">
      <input type="hidden" name="lang" value={lang} />
      {handle ? (
        <Link href={handlePath(lang, handle)} className="font-semibold text-ink no-underline">@{handle}</Link>
      ) : (
        <>
          <HandleGate lang={lang} />
          <Link href={`/${lang}/welcome/handle`} className="font-semibold text-accent no-underline">{dict.handle.choose}</Link>
        </>
      )}
      <Link href={`/${lang}/settings`} className="text-ink no-underline">{dict.nav.settings}</Link>
      <button className="rounded-md border border-line-strong px-2.5 py-1.5 text-ink hover:bg-ground">{dict.auth.signOut}</button>
    </form>
  );
}

/** The header's "Following" link, signed in only (D-068). Reads cookies: render inside <Suspense>. */
export async function FollowingNav({ lang, dict }: { lang: string; dict: Dictionary }) {
  const account = await getAccount();
  return account ? <FollowingLink lang={lang} label={dict.nav.following} /> : null;
}
