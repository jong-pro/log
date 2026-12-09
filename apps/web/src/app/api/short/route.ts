import { rpc } from "@/lib/ext-api";
import { cors, ipHash, SHORT_HOST } from "@/lib/short-links";

/** Kai's "Short link" (D-074): stores the review hash ("s=…&r=…") and returns https://l.jong.pro/<code>. */
export async function POST(req: Request) {
  const headers = cors(req);
  if (!headers["Access-Control-Allow-Origin"]) return Response.json({ error: "forbidden" }, { status: 403, headers });
  const body = (await req.json().catch(() => null)) as { hash?: unknown } | null;
  const hash = typeof body?.hash === "string" ? body.hash.replace(/^#/, "") : "";
  if (!hash) return Response.json({ error: "invalid" }, { status: 400, headers });
  const r = await rpc("short_link_create", { p_hash: hash, p_ip_hash: await ipHash(req) });
  if (r.status === 200 && typeof r.data === "string") {
    return Response.json({ code: r.data, url: `https://${SHORT_HOST}/${r.data}` }, { headers });
  }
  if (r.message?.includes("rate limited")) return Response.json({ error: "rate_limited" }, { status: 429, headers });
  if (r.message?.includes("invalid review")) return Response.json({ error: "invalid" }, { status: 400, headers });
  return Response.json({ error: "server" }, { status: 502, headers });
}

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: { ...cors(req), "Access-Control-Max-Age": "86400" } });
}
