"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { hasLocale } from "@/lib/i18n";
import { supabaseServer } from "@/lib/supabase/server";
import { getAccount, homeFor } from "@/lib/account";
import { HANDLE_RE } from "@/lib/handle";

export type HandleStatus = "ok" | "invalid" | "reserved" | "taken" | "tooSoon" | "error";

/** Live availability check for the handle field. */
export async function checkHandle(handle: string): Promise<HandleStatus> {
  if (!HANDLE_RE.test(handle)) return "invalid";
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("handle_status", { p_handle: handle });
  return error ? "error" : (data as HandleStatus);
}

async function save(handle: string): Promise<HandleStatus> {
  if (!HANDLE_RE.test(handle)) return "invalid";
  const sb = await supabaseServer();
  const { error } = await sb.rpc("set_handle", { p_handle: handle });
  if (!error) return "ok";
  const m = error.message;
  return m.includes("too soon") ? "tooSoon" : m.includes("taken") ? "taken" : m.includes("reserved") ? "reserved" : m.includes("invalid") ? "invalid" : "error";
}

const langOf = (form: FormData) => {
  const l = String(form.get("lang") ?? "");
  return hasLocale(l) ? l : "en";
};

/** First-login step (also shown once to existing users without a handle). */
export async function saveHandleOnboarding(_: HandleStatus | null, form: FormData): Promise<HandleStatus> {
  const lang = langOf(form);
  const status = await save(String(form.get("handle") ?? "").trim());
  if (status !== "ok") return status;
  const account = await getAccount();
  redirect(account ? homeFor(lang, account) : `/${lang}`);
}

/** Settings → Profile. */
export async function saveHandleSettings(_: HandleStatus | null, form: FormData): Promise<HandleStatus> {
  const status = await save(String(form.get("handle") ?? "").trim());
  if (status === "ok") refresh(); // header and links show the new @handle
  return status;
}
