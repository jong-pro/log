import { bearer, failure, rpc } from "@/lib/ext-api";

/** The extension's account: linked Tenhou name and submission count. */
export async function GET(req: Request) {
  const token = bearer(req);
  if (!token) return Response.json({ error: "invalid_token" }, { status: 401 });
  const r = await rpc("ext_whoami", { p_token: token });
  if (r.status !== 200) return failure(r);
  const row = (r.data as { name: string | null; submitted: number; last_submitted: string | null }[])[0];
  return Response.json({ name: row?.name ?? null, submitted: Number(row?.submitted ?? 0), lastSubmitted: row?.last_submitted ?? null });
}
