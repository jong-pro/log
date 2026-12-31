/** Who may use /api/majsoul (D-084): Kai's pages, for a browser holding the key cookie. */
const ORIGINS = new Set(["https://kai.jong.pro", "https://kai-edge.jong.pro"]);
export const KEY_COOKIE = "kai_majsoul";

/** CORS headers, or null when the request isn't from Kai. Credentialed, so never "*". */
export function kaiCors(req: Request): Record<string, string> | null {
  const origin = req.headers.get("origin") ?? "";
  if (!ORIGINS.has(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After",
    "Cache-Control": "private, no-store",
    Vary: "Origin",
  };
}

/** The key from the cookie, or null when missing or malformed. The database checks it. */
export function keyOf(req: Request): string | null {
  const m = new RegExp(`(?:^|;\\s*)${KEY_COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(req.headers.get("cookie") ?? "");
  return m ? m[1]! : null;
}

export function preflight(req: Request): Response {
  const headers = kaiCors(req);
  return new Response(null, { status: headers ? 204 : 403, headers: headers ? { ...headers, "Access-Control-Max-Age": "86400" } : { Vary: "Origin" } });
}

export const forbidden = (headers: Record<string, string> | null) =>
  Response.json({ error: "forbidden" }, { status: 403, headers: headers ?? { Vary: "Origin" } });
