"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/lib/i18n";
import { supabaseServer } from "@/lib/supabase/server";

/** Issues a scoped extension token for the signed-in user (connect page). Returned once, stored hashed. */
export async function createExtensionToken(label: string): Promise<{ token?: string; error?: string }> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("create_extension_token", { p_label: label.slice(0, 40) });
  if (error) return { error: error.message.includes("link a tenhou name first") ? "linkRequired" : "generic" };
  return { token: data as string };
}

/** Discards a token the page couldn't hand to the extension. */
export async function discardExtensionToken(token: string): Promise<void> {
  const sb = await supabaseServer();
  await sb.rpc("ext_revoke", { p_token: token });
}

/** Settings → Browser extension → Disconnect. */
export async function revokeExtension(form: FormData): Promise<void> {
  const l = String(form.get("lang") ?? "");
  const lang = hasLocale(l) ? l : "en";
  const id = Number(form.get("id"));
  if (Number.isSafeInteger(id)) {
    const sb = await supabaseServer();
    await sb.rpc("revoke_extension_token", { p_id: id });
  }
  redirect(`/${lang}/settings#extension`);
}
