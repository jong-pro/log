/**
 * Where the auth callback sends the browser: the same-site `next` path (which may carry a query, e.g.
 * /en/extension/connect?app=android), else the first-login router; on failure the sign-in page with an error.
 * `next` is resolved as a URL, never assigned to `pathname`, which would encode its `?` and 404.
 */
export function callbackDestination(origin: string, lang: string, nextParam: string, ok: boolean): URL {
  if (!ok) return new URL(`/${lang}/signin?error=generic`, origin);
  const safe = nextParam.startsWith(`/${lang}/`) && !nextParam.startsWith("//") && !nextParam.includes("\\");
  const dest = new URL(safe ? nextParam : `/${lang}/welcome`, origin);
  return dest.origin === new URL(origin).origin ? dest : new URL(`/${lang}/welcome`, origin);
}
