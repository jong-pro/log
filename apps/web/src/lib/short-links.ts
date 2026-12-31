/** Kai short links (D-074): created from Kai, served to Kai. */
export const SHORT_HOST = "l.jong.pro";
const KAI_ORIGINS = new Set(["https://kai.jong.pro", "https://kai-edge.jong.pro", "http://localhost:5173"]);

/** CORS headers for Kai's requests: creating is allowed only from Kai's origins; reading from anywhere. */
export function cors(req: Request, anyOrigin = false): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allow = anyOrigin ? "*" : KAI_ORIGINS.has(origin) ? origin : "";
  return allow
    ? { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : { Vary: "Origin" };
}

/** sha256(UTC day + client IP), hex: rate-limits link creation without keeping the IP. */
export async function ipHash(req: Request): Promise<string> {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || req.headers.get("x-real-ip") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}|${ip}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
