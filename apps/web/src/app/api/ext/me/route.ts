import { bearer, failure, rpc } from "@/lib/ext-api";

/** The extension's account: linked Tenhou names (main first, D-066) and submission count. */
export async function GET(req: Request) {
  const token = bearer(req);
  if (!token) return Response.json({ error: "invalid_token" }, { status: 401 });
  const r = await rpc("ext_whoami", { p_token: token });
  if (r.status !== 200) return failure(r);
  const row = (r.data as { name: string | null; names: string[] | null; submitted: number; last_submitted: string | null }[])[0];
  return Response.json({ name: row?.name ?? null, names: row?.names ?? [], submitted: Number(row?.submitted ?? 0), lastSubmitted: row?.last_submitted ?? null });
}
