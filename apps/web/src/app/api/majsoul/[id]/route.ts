import { rpc } from "@/lib/ext-api";
import { envToken, fetchRecord, GAME_ID, MajsoulError } from "@/lib/majsoul";
import { envKey, forbidden, kaiCors, preflight } from "@/lib/majsoul-access";

/**
 * Kai opening a Mahjong Soul link (D-084): the game's raw record, saved or fetched now. At most one fetch every 60
 * seconds for everyone together; the database hands out the minute (majsoul_claim). The token is the MAJSOUL_TOKEN
 * environment variable; MAJSOUL_KEY opens the database functions. A Vercel monitor emails the owner when this route is
 * called more than 20 times in an hour (D-087).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = kaiCors(req);
  if (!headers) return forbidden(headers);
  const fail = (error: string, status: number, extra: Record<string, string> = {}) =>
    Response.json({ error }, { status, headers: { ...headers, ...extra } });
  const send = (b: Uint8Array) => new Response(new Uint8Array(b), { headers: { ...headers, "Content-Type": "application/octet-stream" } });
  if (!GAME_ID.test(id)) return fail("not_found", 404);
  const key = envKey();
  if (!key) {
    console.error("majsoul: MAJSOUL_KEY is missing or malformed");
    return fail("server", 502);
  }

  const r = await rpc("majsoul_claim", { p_key: key, p_game: id });
  if (r.status !== 200 || !r.data) {
    console.error("majsoul claim:", r.status, r.message); // "forbidden": MAJSOUL_KEY doesn't match the stored hash
    return fail("server", 502);
  }
  const claim = r.data as { record?: string; wait?: number };
  if (claim.record) return send(Buffer.from(claim.record, "base64"));
  if (claim.wait) return Response.json({ error: "wait", wait: claim.wait }, { status: 429, headers: { ...headers, "Retry-After": String(claim.wait) } });
  const token = envToken();
  if (!token) {
    console.error("majsoul: MAJSOUL_TOKEN is missing or not what the extension copies");
    return fail("token", 409);
  }

  try {
    const record = await fetchRecord(token, id);
    const saved = await rpc("majsoul_save", { p_key: key, p_game: id, p_record: Buffer.from(record).toString("base64") });
    if (saved.status >= 300) console.error("majsoul: couldn't save the record", saved.message);
    return send(record);
  } catch (e) {
    const kind = e instanceof MajsoulError ? e.kind : "unreachable";
    console.error("majsoul fetch:", (e as Error).message); // method and code only, never the token
    if (kind === "token") return fail("token", 409);
    return kind === "not_found" ? fail("not_found", 404) : fail(kind, 502);
  }
}

export const OPTIONS = preflight;
