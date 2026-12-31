import { rpc } from "@/lib/ext-api";
import { parseToken } from "@/lib/majsoul";
import { forbidden, kaiCors, keyOf, preflight } from "@/lib/majsoul-access";

/** Saves a new Mahjong Soul token, pasted into Kai (D-084). Nothing ever sends it back. */
export async function POST(req: Request) {
  const headers = kaiCors(req);
  const key = keyOf(req);
  if (!headers || !key) return forbidden(headers);
  const token = parseToken(await req.json().catch(() => null));
  if (!token) return Response.json({ error: "invalid" }, { status: 400, headers });
  const r = await rpc("majsoul_set_token", { p_key: key, p_token: token });
  if (r.message === "forbidden") return forbidden(headers);
  if (r.status >= 300) return Response.json({ error: "server" }, { status: 502, headers });
  return Response.json({ ok: true }, { headers });
}

export const OPTIONS = preflight;
