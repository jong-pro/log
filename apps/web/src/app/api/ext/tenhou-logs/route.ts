import { parseLogRef } from "@anyriichi/shared";
import { bearer, failure, rpc } from "@/lib/ext-api";

/** Submits Tenhou log ids found by the extension; same rules as the Submit page (D-012, D-060). */
export async function POST(req: Request) {
  const token = bearer(req);
  if (!token) return Response.json({ error: "invalid_token" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  const results: { log_id: string; status: string }[] = [];
  const ranked: string[] = [];
  for (const id of new Set(ids)) {
    const ref = parseLogRef(id);
    if (!ref || "error" in ref || ref.platform !== "tenhou") results.push({ log_id: id, status: "invalid" });
    else if (!ref.ranked) results.push({ log_id: id, status: "notRanked" });
    else ranked.push(ref.id);
  }
  if (ranked.length) {
    const r = await rpc("ext_submit_logs", { p_token: token, p_ids: ranked });
    if (r.status !== 200) return failure(r);
    results.push(...(r.data as { log_id: string; status: string }[]));
  }
  return Response.json({ results });
}
