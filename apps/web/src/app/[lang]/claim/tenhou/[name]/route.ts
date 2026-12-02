import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/lib/i18n";
import { getAccount, homeFor } from "@/lib/account";
import { CLAIM_COOKIE, CLAIM_MAX_AGE, encodeClaimIntent } from "@/lib/claim-intent";
import { isTenhouGuest } from "@/lib/tenhou-guest";

/**
 * "Claim this player" (D-066): remembers the intent and sends the user on. Signed out → sign-up (signing in
 * comes back here); first login unfinished → the onboarding flow (its link step opens on this player);
 * otherwise → Settings, where "Add another Tenhou account" opens on it.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/[lang]/claim/tenhou/[name]">) {
  const { lang: raw, name: rawName } = await ctx.params;
  const lang = hasLocale(raw) ? raw : "en";
  const name = decodeURIComponent(rawName).trim();
  const dest = request.nextUrl.clone();
  dest.search = "";
  if (!name || name.length > 32 || isTenhouGuest(name)) {
    dest.pathname = `/${lang}`;
    return NextResponse.redirect(dest);
  }
  const account = await getAccount();
  if (!account) {
    dest.pathname = `/${lang}/signin`;
    dest.searchParams.set("mode", "signup");
    dest.searchParams.set("next", `/${lang}/claim/tenhou/${encodeURIComponent(name)}`);
  } else if (!account.profile?.handle || !account.profile?.onboarded_at) {
    dest.pathname = homeFor(lang, account);
  } else {
    dest.pathname = `/${lang}/settings`;
    dest.searchParams.set("claim", "1");
    dest.hash = "accounts";
  }
  const res = NextResponse.redirect(dest);
  res.cookies.set(CLAIM_COOKIE, encodeClaimIntent({ platform: "tenhou", name }), {
    maxAge: CLAIM_MAX_AGE, path: "/", sameSite: "lax", secure: request.nextUrl.protocol === "https:",
  });
  return res;
}
