import "server-only";
import type { LogViewer } from "@/lib/tenhou-data";
import { cache } from "react";
import { supabaseServer } from "./supabase/server";

export interface Account {
  userId: string;
  email: string | null;
  provider: string | null; // sign-in method: email | google | discord
  profile: { log_visibility: "public" | "private"; log_viewer: LogViewer; onboarded_at: string | null; handle: string | null; handle_changed_at: string | null } | null;
  /** Suggested handle source for the first-login step: provider name or email local part. */
  nameHint: string | null;
  /** Main Tenhou account: first verified claim, else the earliest (header, home page). */
  tenhou: TenhouClaim | null;
  /** Every Tenhou claim, main first (D-066: alts allowed). */
  tenhouAll: TenhouClaim[];
}

export interface TenhouClaim { name: string; status: string; playerId: number }

/** The signed-in user with profile and Tenhou claim, or null (once per request). Reads cookies: call inside <Suspense>. */
export const getAccount = cache(async function getAccount(): Promise<Account | null> {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const user = data.user;
  if (!user) return null;
  const [{ data: profile }, { data: claims }] = await Promise.all([
    sb.from("profiles").select("log_visibility,log_viewer,onboarded_at,handle,handle_changed_at").eq("user_id", user.id).maybeSingle(),
    sb.from("player_claims").select("id,status,player_id,opened_at,players(display_name)").eq("platform", "tenhou")
      .eq("user_id", user.id).not("status", "in", "(revoked,rejected)").order("opened_at").order("id"),
  ]);
  const rows = (claims ?? []) as unknown as { status: string; player_id: number; players: { display_name: string } | null }[];
  const tenhouAll: TenhouClaim[] = rows
    .filter((c) => c.players)
    .map((c) => ({ name: c.players!.display_name, status: c.status, playerId: c.player_id }))
    .sort((a, b) => Number(b.status === "verified") - Number(a.status === "verified")); // stable: earliest first within
  return {
    userId: user.id,
    email: user.email ?? null,
    provider: (user.app_metadata?.provider as string | undefined) ?? null,
    nameHint: (user.user_metadata?.user_name ?? user.user_metadata?.preferred_username ?? user.user_metadata?.name ?? user.email?.split("@")[0] ?? null) as string | null,
    profile: (profile as Account["profile"]) ?? null,
    tenhou: tenhouAll[0] ?? null,
    tenhouAll,
  };
});

/** Where a signed-in user lands: unfinished first-login flow, their Tenhou page, or home. */
export function homeFor(lang: string, account: Account): string {
  if (!account.profile?.handle) return `/${lang}/welcome/handle`;
  if (!account.profile?.onboarded_at) return `/${lang}/welcome/link`;
  if (account.tenhou) return `/${lang}/tenhou/${encodeURIComponent(account.tenhou.name)}`;
  return `/${lang}`;
}

/** A Tenhou name is linked (any open claim): required to submit logs (D-060). */
export const hasLinkedTenhou = (a: Account) => a.tenhouAll.length > 0;
