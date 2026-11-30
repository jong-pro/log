import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { locales, negotiateLocale } from "@/lib/i18n";

/**
 * 1. Redirect locale-less paths to /en or /ja based on Accept-Language.
 * 2. Refresh the Supabase session cookie when one is present (skipped for anonymous visitors).
 */
export async function proxy(request: NextRequest) {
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
  matcher: ["/((?!_next|api|favicon.ico|.*\\..*).*)"],
};
