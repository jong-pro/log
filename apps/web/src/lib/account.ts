import "server-only";
import { supabaseServer } from "./supabase/server";

export interface Account {
  userId: string;
  email: string | null;
  provider: string | null; // sign-in method: email | google | discord
  profile: { log_visibility: "public" | "private"; onboarded_at: string | null; handle: string | null; handle_changed_at: string | null } | null;
  /** Suggested handle source for the first-login step: provider name or email local part. */
  nameHint: string | null;
  tenhou: { name: string; status: string; playerId: number } | null;
}

/** The signed-in user with profile and Tenhou claim, or null. Reads cookies: call inside <Suspense>. */
export async function getAccount(): Promise<Account | null> {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const user = data.user;
  if (!user) return null;
  const [{ data: profile }, { data: claims }] = await Promise.all([
    sb.from("profiles").select("log_visibility,onboarded_at,handle,handle_changed_at").eq("user_id", user.id).maybeSingle(),
    sb.from("player_claims").select("status,player_id,players(display_name)").eq("platform", "tenhou").limit(1),
  ]);
  const claim = (claims?.[0] ?? null) as { status: string; player_id: number; players: { display_name: string } | null } | null;
  return {
    userId: user.id,
    email: user.email ?? null,
    provider: (user.app_metadata?.provider as string | undefined) ?? null,
    nameHint: (user.user_metadata?.user_name ?? user.user_metadata?.preferred_username ?? user.user_metadata?.name ?? user.email?.split("@")[0] ?? null) as string | null,
    profile: (profile as Account["profile"]) ?? null,
    tenhou: claim?.players ? { name: claim.players.display_name, status: claim.status, playerId: claim.player_id } : null,
  };
}

/** Where a signed-in user lands: unfinished first-login flow, their Tenhou page, or home. */
export function homeFor(lang: string, account: Account): string {
  if (!account.profile?.handle) return `/${lang}/welcome/handle`;
  if (!account.profile?.onboarded_at) return `/${lang}/welcome/link`;
  if (account.tenhou) return `/${lang}/tenhou/${encodeURIComponent(account.tenhou.name)}`;
  return `/${lang}`;
}

/** A Tenhou name is linked (any open claim): required to submit logs (D-060). */
export const hasLinkedTenhou = (a: Account) => !!a.tenhou && !["revoked", "rejected"].includes(a.tenhou.status);
