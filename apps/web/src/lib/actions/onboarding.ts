"use server";

import { redirect } from "next/navigation";
import { isTenhouGuest } from "@/lib/tenhou-guest";
import { parseLogRefs } from "@anyriichi/shared";
import { hasLocale } from "@/lib/i18n";
import { supabaseServer } from "@/lib/supabase/server";
import { searchTenhouPlayers, type PlayerSummary } from "@/lib/tenhou-data";
import { clearClaimIntent } from "@/lib/claim-intent-server";

const TENHOU_ID = /^ID[0-9A-Za-z]{8}-[0-9A-Za-z]{8}$/;

export async function searchPlayers(q: string): Promise<PlayerSummary[]> {
  return q.trim().length < 1 ? [] : searchTenhouPlayers(q);
}

/** Starts a Tenhou ID verification (D-053). The ID goes straight to the database for one worker login. */
export async function startTenhouIdVerification(id: string): Promise<{ requestId?: number; error?: string }> {
  const trimmed = id.trim();
  if (!TENHOU_ID.test(trimmed)) return { error: "invalidId" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("request_tenhou_id_verification", { p_tenhou_id: trimmed });
  if (error) return { error: error.message.includes("too many") ? "tooMany" : error.code === "42501" ? "signedOut" : "generic" };
  return { requestId: data as number };
}

export async function tenhouIdVerificationStatus(
  requestId: number,
): Promise<{ status: "queued" | "verified" | "failed"; error: string | null; name: string | null } | null> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("tenhou_id_verification_status", { p_request: requestId });
  const row = (data as { status: "queued" | "verified" | "failed"; error: string | null; player_name: string | null }[] | null)?.[0];
  if (row?.status === "verified") await clearClaimIntent(); // an account is linked: the claim intent is done (D-066)
  return row ? { status: row.status, error: row.error, name: row.player_name } : null;
}

export async function claimTenhouName(name: string): Promise<{ error?: string }> {
  const n = name.trim();
  if (!n || n.length > 32) return { error: "generic" };
  if (isTenhouGuest(n)) return { error: "guestName" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("claim_player", { p_platform: "tenhou", p_name: n });
  if (error) return { error: "generic" };
  await clearClaimIntent();
  return {};
}

export async function savePrivacy(form: FormData): Promise<void> {
  const lang = String(form.get("lang"));
  const vis = form.get("visibility") === "private" ? "private" : "public";
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect(`/${hasLocale(lang) ? lang : "en"}/signin`);
  await sb.from("profiles").update({ log_visibility: vis }).eq("user_id", data.user.id);
  redirect(`/${hasLocale(lang) ? lang : "en"}/welcome/first-log`);
}

export interface SubmitResult {
  rows: { line: string; id: string | null; status: string }[];
}

/** Lines handled per paste; more are listed as "tooMany" (never dropped silently). */
const MAX_LINES = 1000;
/** submit_logs accepts at most 200 ids per call. */
const RPC_CHUNK = 200;

/** Submits pasted logs. Tenhou ranked logs go to the queue; everything else gets a reason. */
export async function submitLogs(text: string, source: "paste" | "onboarding"): Promise<SubmitResult> {
  const parsed = parseLogRefs(text);
  const rows: SubmitResult["rows"] = [];
  const ids: string[] = [];
  for (const [i, { line, result }] of parsed.entries()) {
    if (i >= MAX_LINES) rows.push({ line, id: null, status: "tooMany" });
    else if (!result) rows.push({ line, id: null, status: "notALog" });
    else if ("error" in result) rows.push({ line, id: null, status: "anonymousShare" });
    else if (result.platform === "majsoul") rows.push({ line, id: result.uuid, status: "majsoulLater" });
    else if (!result.ranked) rows.push({ line, id: result.id, status: "notRanked" });
    else {
      rows.push({ line, id: result.id, status: "pending" });
      ids.push(result.id);
    }
  }
  if (ids.length) {
    const sb = await supabaseServer();
    const unique = [...new Set(ids)];
    const byId = new Map<string, string>();
    let failed: string | null = null;
    for (let i = 0; i < unique.length && !failed; i += RPC_CHUNK) {
      const { data, error } = await sb.rpc("submit_logs", { p_ids: unique.slice(i, i + RPC_CHUNK), p_source: source });
      if (error) failed = error.message.includes("link a tenhou name first") ? "linkRequired" : "error";
      for (const r of (data as { log_id: string; status: string }[] | null) ?? []) byId.set(r.log_id, r.status);
    }
    for (const r of rows) if (r.status === "pending") r.status = byId.get(r.id!) ?? failed ?? "error";
  }
  return { rows };
}

export async function finishOnboarding(form: FormData): Promise<void> {
  const lang = String(form.get("lang"));
  const l = hasLocale(lang) ? lang : "en";
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect(`/${l}/signin`);
  await sb.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("user_id", data.user.id);
  redirect(`/${l}/welcome`);
}
