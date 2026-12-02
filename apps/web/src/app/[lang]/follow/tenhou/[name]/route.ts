import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/lib/i18n";
import { FOLLOW_COOKIE, FOLLOW_MAX_AGE, encodeFollowIntent } from "@/lib/follow-intent";
import { isTenhouGuest } from "@/lib/tenhou-guest";

/**
 * The star on a player page for signed-out visitors (D-068): remembers the player and goes to sign-in, which
 * returns to follow/continue (a page: only a page's redirect updates the address bar after client-side sign-in).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/[lang]/follow/tenhou/[name]">) {
  const { lang: raw, name: rawName } = await ctx.params;
  const lang = hasLocale(raw) ? raw : "en";
  const name = decodeURIComponent(rawName).trim();
  const dest = request.nextUrl.clone();
  dest.search = "";
  if (!name || name.length > 32 || isTenhouGuest(name)) {
    dest.pathname = `/${lang}`;
    return NextResponse.redirect(dest);
  }
  dest.pathname = `/${lang}/signin`;
  dest.searchParams.set("next", `/${lang}/follow/continue`);
  const res = NextResponse.redirect(dest);
  res.cookies.set(FOLLOW_COOKIE, encodeFollowIntent({ platform: "tenhou", name }), {
    maxAge: FOLLOW_MAX_AGE, path: "/", sameSite: "lax", secure: request.nextUrl.protocol === "https:",
  });
  return res;
}
