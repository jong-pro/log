import { rpc } from "@/lib/ext-api";
import { fetchRecord, GAME_ID, MajsoulError, parseToken } from "@/lib/majsoul";
import { forbidden, kaiCors, keyOf, preflight } from "@/lib/majsoul-access";

/**
 * Kai opening a Mahjong Soul link (D-084): the game's raw record, saved or fetched now. At most one fetch every 60
 * seconds for everyone together; the database hands out the minute (majsoul_claim).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = kaiCors(req);
  const key = keyOf(req);
  if (!headers || !key) return forbidden(headers);
  const fail = (error: string, status: number, extra: Record<string, string> = {}) =>
    Response.json({ error }, { status, headers: { ...headers, ...extra } });
  const send = (b: Uint8Array) => new Response(new Uint8Array(b), { headers: { ...headers, "Content-Type": "application/octet-stream" } });
  if (!GAME_ID.test(id)) return fail("not_found", 404);

  const r = await rpc("majsoul_claim", { p_key: key, p_game: id });
  if (r.message === "forbidden") return forbidden(headers);
  if (r.status !== 200 || !r.data) return fail("server", 502);
  const claim = r.data as { record?: string; wait?: number; no_token?: boolean; token?: unknown };
  if (claim.record) return send(Buffer.from(claim.record, "base64"));
  if (claim.wait) return Response.json({ error: "wait", wait: claim.wait }, { status: 429, headers: { ...headers, "Retry-After": String(claim.wait) } });
  const token = parseToken(claim.token);
  if (!token) return fail("token", 409);

  try {
    const record = await fetchRecord(token, id);
    const saved = await rpc("majsoul_save", { p_key: key, p_game: id, p_record: Buffer.from(record).toString("base64") });
    if (saved.status >= 300) console.error("majsoul: couldn't save the record", saved.message);
    return send(record);
  } catch (e) {
    const kind = e instanceof MajsoulError ? e.kind : "unreachable";
    console.error("majsoul fetch:", (e as Error).message); // method and code only, never the token
    if (kind === "token") {
      await rpc("majsoul_token_refused", { p_key: key, p_token: claim.token });
      return fail("token", 409);
    }
    return kind === "not_found" ? fail("not_found", 404) : fail(kind, 502);
  }
}

export const OPTIONS = preflight;
