"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/lib/i18n";
import { supabaseServer } from "@/lib/supabase/server";

function langOf(form: FormData): string {
  const l = String(form.get("lang") ?? "");
  return hasLocale(l) ? l : "en";
}

/** Saves the account-wide log visibility (D-051) and returns to Settings. */
export async function saveVisibility(form: FormData): Promise<void> {
  const lang = langOf(form);
  const vis = form.get("visibility") === "private" ? "private" : "public";
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect(`/${lang}/signin?next=/${lang}/settings`);
  await sb.from("profiles").update({ log_visibility: vis }).eq("user_id", data.user.id);
  redirect(`/${lang}/settings?saved=privacy#privacy`);
}

/** Saves where "view log" links open (D-076) and returns to Settings. */
export async function saveLogViewer(form: FormData): Promise<void> {
  const lang = langOf(form);
  const viewer = form.get("viewer") === "tenhou" ? "tenhou" : "kai";
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect(`/${lang}/signin?next=/${lang}/settings`);
  await sb.from("profiles").update({ log_viewer: viewer }).eq("user_id", data.user.id);
  redirect(`/${lang}/settings?saved=viewer#viewer`);
}

/** Removes one of the user's Tenhou links (any status). Stats stay public (D-030). */
export async function unlinkTenhou(form: FormData): Promise<void> {
  const lang = langOf(form);
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect(`/${lang}/signin?next=/${lang}/settings`);
  const player = Number(form.get("player"));
  if (Number.isSafeInteger(player) && player > 0) await sb.rpc("unlink_player", { p_player: player });
  redirect(`/${lang}/settings`);
}
