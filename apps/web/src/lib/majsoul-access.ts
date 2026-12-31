/** Who may use /api/majsoul (D-084, D-087): Kai's pages, for any visitor. */
const ORIGINS = new Set(["https://kai.jong.pro", "https://kai-edge.jong.pro"]);

/** CORS headers, or null when the request isn't from Kai. */
export function kaiCors(req: Request): Record<string, string> | null {
  const origin = req.headers.get("origin") ?? "";
  if (!ORIGINS.has(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Expose-Headers": "Retry-After",
    "Cache-Control": "private, no-store",
    Vary: "Origin",
  };
}

/**
 * The key the majsoul_* database functions ask for, from MAJSOUL_KEY, or null when missing or malformed. They can be
 * called with the public anon key, so without it anyone could save made-up records or use up the minute.
 */
export function envKey(text = process.env.MAJSOUL_KEY): string | null {
  const key = text?.trim() ?? "";
  return /^[0-9a-f]{64}$/.test(key) ? key : null;
}

export function preflight(req: Request): Response {
  const headers = kaiCors(req);
  return new Response(null, { status: headers ? 204 : 403, headers: headers ? { ...headers, "Access-Control-Max-Age": "86400" } : { Vary: "Origin" } });
}

export const forbidden = (headers: Record<string, string> | null) =>
  Response.json({ error: "forbidden" }, { status: 403, headers: headers ?? { Vary: "Origin" } });
