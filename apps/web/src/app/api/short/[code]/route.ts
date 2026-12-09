import { rpc } from "@/lib/ext-api";
import { cors } from "@/lib/short-links";

/** Kai opening kai.jong.pro/#l=<code> (D-074): returns the stored hash. Links never change, so cache for a year. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const headers = cors(req, true);
  if (!/^[A-Za-z0-9]{7}$/.test(code)) return Response.json({ error: "not_found" }, { status: 404, headers });
  const r = await rpc("short_link_get", { p_code: code });
  if (r.status !== 200) return Response.json({ error: "server" }, { status: 502, headers });
  if (typeof r.data !== "string") return Response.json({ error: "not_found" }, { status: 404, headers });
  return Response.json({ hash: r.data }, { headers: { ...headers, "Cache-Control": "public, max-age=31536000, immutable" } });
}

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req, true) });
}
