import "server-only";

/**
 * Browser-extension API helpers (docs/design/extension/browser-extension.md). The extension has no Supabase
 * session: it sends its scoped token as a Bearer header, and these routes call token-checking RPCs with the
 * anon key. Never the service role.
 */
export function bearer(req: Request): string | null {
  const m = /^Bearer (ar_[0-9a-f]{64})$/.exec(req.headers.get("authorization") ?? "");
  return m ? m[1]! : null;
}

export async function rpc(name: string, body: unknown): Promise<{ status: number; data: unknown; message?: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase env vars are not set");
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, message: (data as { message?: string } | null)?.message };
}

/** Maps RPC failures to extension-facing errors. */
export function failure(r: { status: number; message?: string }): Response {
  if (r.message?.includes("invalid token")) return Response.json({ error: "invalid_token" }, { status: 401 });
  if (r.message?.includes("link a tenhou name first")) return Response.json({ error: "link_required" }, { status: 409 });
  return Response.json({ error: "server" }, { status: 502 });
}
