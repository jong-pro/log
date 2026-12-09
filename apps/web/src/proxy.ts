import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { locales, negotiateLocale } from "@/lib/i18n";
import { SHORT_HOST } from "@/lib/short-links";

// Hosts whose pages permanently redirect (308, path and query kept) to CANONICAL_HOST, log.jong.pro (D-067, D-073).
// anyriichi.com stays on Vercel for this. Preview deployments (anyriichi-*-joshk0.vercel.app) are not listed, so they
// keep working on their own URLs. API routes are not redirected (see matcher), so extensions built for anyriichi.com
// keep working there until they update.
const LEGACY_HOSTS = new Set(["anyriichi.com", "www.anyriichi.com", "anyriichi.vercel.app"]);

/**
 * 0. On l.jong.pro, send short links to Kai (D-074).
 * 1. Redirect the old production host and www to the canonical domain (when CANONICAL_HOST is set).
 * 2. Redirect locale-less paths to /en or /ja based on Accept-Language.
 * 3. Refresh the Supabase session cookie when one is present (skipped for anonymous visitors).
 */
export async function proxy(request: NextRequest) {
  // A bare host ("log.jong.pro"); a URL ("https://log.jong.pro/") is tolerated and reduced to its host.
  const canonical = process.env.CANONICAL_HOST?.trim().replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "") || undefined;
  const host = request.headers.get("host") ?? "";
  // l.jong.pro (D-074): /<code> → Kai, which fetches the review from /api/short/<code>; anything else → jong.pro.
  if (host === SHORT_HOST) {
    const code = /^\/([A-Za-z0-9]{7})$/.exec(request.nextUrl.pathname)?.[1];
    return NextResponse.redirect(code ? `https://kai.jong.pro/#l=${code}` : "https://jong.pro/", code ? 301 : 302);
  }
  if (canonical && LEGACY_HOSTS.has(host) && host !== canonical) {
    const to = request.nextUrl.clone();
    to.protocol = "https:";
    to.host = canonical;
    to.port = "";
    return NextResponse.redirect(to, 308);
  }
  const { pathname } = request.nextUrl;
  const hasLocale = locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (!hasLocale) {
    request.nextUrl.pathname = `/${negotiateLocale(request.headers.get("accept-language"))}${pathname}`;
    return NextResponse.redirect(request.nextUrl);
  }
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return;

  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  await sb.auth.getUser(); // refreshes an expired access token
  return response;
}

export const config = {
  // Pages only; API routes and static files are served on any host (the extension calls the canonical one).
  matcher: ["/((?!_next|api|favicon.ico|.*\\..*).*)"],
};
