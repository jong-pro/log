import { bearer, rpc } from "@/lib/ext-api";

/** Revokes the extension's own token (popup "Disconnect"). */
export async function POST(req: Request) {
  const token = bearer(req);
  if (token) await rpc("ext_revoke", { p_token: token });
  return new Response(null, { status: 204 });
}
