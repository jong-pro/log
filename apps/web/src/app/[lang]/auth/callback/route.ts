import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { hasLocale } from "@/lib/i18n";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Lands OAuth sign-ins (?code=) and email links (?token_hash=&type= or ?code= with PKCE), then
 * redirects to a same-site `next` path (default: the first-login router).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/[lang]/auth/callback">) {
  const { lang: raw } = await ctx.params;
  const lang = hasLocale(raw) ? raw : "en";
  const url = request.nextUrl;
  const nextParam = url.searchParams.get("next") ?? "";
  const next = nextParam.startsWith(`/${lang}/`) && !nextParam.startsWith("//") ? nextParam : `/${lang}/welcome`;

  const sb = await supabaseServer();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  const dest = request.nextUrl.clone();
  dest.search = "";
  if (ok) dest.pathname = next;
  else {
    dest.pathname = `/${lang}/signin`;
    dest.searchParams.set("error", "generic");
  }
  return NextResponse.redirect(dest);
}
