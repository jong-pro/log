"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasLocale } from "@/lib/i18n";
import { supabaseServer } from "@/lib/supabase/server";

export interface FormState {
  error?: string; // dictionary key under auth.errors
  sent?: "confirm" | "reset";
}

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function field(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function langOf(form: FormData): string {
  const l = field(form, "lang");
  return hasLocale(l) ? l : "en";
}

/** Only same-site relative paths are allowed as post-sign-in destinations. */
function safeNext(lang: string, next: string): string {
  return next.startsWith(`/${lang}/`) && !next.startsWith("//") ? next : `/${lang}/welcome`;
}

function errorKey(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "invalidLogin";
  if (m.includes("not confirmed")) return "notConfirmed";
  if (m.includes("already registered")) return "alreadyRegistered";
  if (m.includes("password")) return "weakPassword";
  if (m.includes("rate limit") || m.includes("too many")) return "rateLimited";
  return "generic";
}

export async function signInWithPassword(_: FormState, form: FormData): Promise<FormState> {
  const lang = langOf(form);
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: field(form, "email"), password: String(form.get("password") ?? "") });
  if (error) return { error: errorKey(error.message) };
  redirect(safeNext(lang, field(form, "next")));
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const lang = langOf(form);
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signUp({
    email: field(form, "email"),
    password: String(form.get("password") ?? ""),
    options: { emailRedirectTo: `${await origin()}/${lang}/auth/callback?next=/${lang}/welcome`, data: { locale: lang } },
  });
  if (error) return { error: errorKey(error.message) };
  if (data.session) redirect(`/${lang}/welcome`); // confirmations off (local dev)
  return { sent: "confirm" };
}

export async function signInWithProvider(form: FormData): Promise<void> {
  const lang = langOf(form);
  const provider = field(form, "provider");
  if (provider !== "google" && provider !== "discord") return;
  const sb = await supabaseServer();
  const next = safeNext(lang, field(form, "next"));
  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${await origin()}/${lang}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect(`/${lang}/signin?error=generic`);
  redirect(data.url);
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const lang = langOf(form);
  const sb = await supabaseServer();
  const { error } = await sb.auth.resetPasswordForEmail(field(form, "email"), {
    redirectTo: `${await origin()}/${lang}/auth/callback?next=/${lang}/account/password`,
  });
  if (error) return { error: errorKey(error.message) };
  return { sent: "reset" };
}

export async function updatePassword(_: FormState, form: FormData): Promise<FormState> {
  const lang = langOf(form);
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password: String(form.get("password") ?? "") });
  if (error) return { error: errorKey(error.message) };
  redirect(`/${lang}/welcome`);
}

export async function signOut(form: FormData): Promise<void> {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect(`/${langOf(form)}`);
}
