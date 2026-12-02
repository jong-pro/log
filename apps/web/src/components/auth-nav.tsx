import Link from "next/link";
import { getAccount } from "@/lib/account";
import { signOut } from "@/lib/actions/auth";
import { handlePath } from "@/lib/handle";
import { HandleGate } from "./handle-gate";
import { FollowingLink } from "./following-link";
import { GuestMenu, UserMenu, type MenuText } from "./user-menu";
import type { Dictionary } from "@/app/[lang]/dictionaries";

const menuText = (dict: Dictionary): MenuText => ({
  ...dict.menu, settings: dict.nav.settings, signOut: dict.auth.signOut, following: dict.nav.following, submit: dict.nav.submit,
});

/** Header account area (D-069): user menu (signed in) or language/theme menu + Sign in. Reads cookies: render inside <Suspense>. */
export async function AuthNav({ lang, dict }: { lang: string; dict: Dictionary }) {
  const account = await getAccount();
  const t = menuText(dict);
  if (!account) {
    return (
      <>
        <GuestMenu lang={lang} t={t} />
        <Link href={`/${lang}/signin`} className="rounded-md bg-accent px-3 py-1.5 font-semibold text-on-accent no-underline hover:bg-accent-hover">
          {dict.nav.signIn}
        </Link>
      </>
    );
  }
  const handle = account.profile?.handle ?? null;
  return (
    <>
      {!handle && <HandleGate lang={lang} />}
      <UserMenu lang={lang} handle={handle} signOut={signOut} t={t}
        account={account.tenhou ? `Tenhou · ${account.tenhou.name}` : null}
        myPageHref={handle ? handlePath(lang, handle) : `/${lang}/welcome/handle`} />
    </>
  );
}

/** The header's "Following" link, signed in only (D-068). Reads cookies: render inside <Suspense>. */
export async function FollowingNav({ lang, dict }: { lang: string; dict: Dictionary }) {
  const account = await getAccount();
  return account ? <FollowingLink lang={lang} label={dict.nav.following} /> : null;
}
