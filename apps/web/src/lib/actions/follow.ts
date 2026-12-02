"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasLocale } from "@/lib/i18n";
import { supabaseServer } from "@/lib/supabase/server";
import { FOLLOW_COOKIE, parseFollowIntent, tenhouPlayerPath } from "@/lib/follow-intent";

export type FollowError = "signin" | "limit" | "failed";

/** Follows or unfollows one player (D-068). */
export async function setFollow(playerId: number, on: boolean): Promise<{ error?: FollowError }> {
  if (!Number.isSafeInteger(playerId) || playerId <= 0) return { error: "failed" };
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) return { error: "signin" };
  const { error } = await sb.rpc("follow_player", { p_player: playerId, p_on: on });
  if (error) return { error: error.message.includes("limit") ? "limit" : "failed" };
  return {};
}

/** After sign-in: follows the starred player from the intent cookie, clears it, and returns to their page. */
export async function applyFollowIntent(lang: string): Promise<void> {
  const l = hasLocale(lang) ? lang : "en";
  const store = await cookies();
  const intent = parseFollowIntent(store.get(FOLLOW_COOKIE)?.value);
  store.delete(FOLLOW_COOKIE);
  if (!intent) redirect(`/${l}/following`);
  const sb = await supabaseServer();
  const { data: user } = await sb.auth.getUser();
  if (!user.user) redirect(`/${l}/signin`);
  const { data: player } = await sb.from("players").select("id").eq("platform", "tenhou").eq("platform_key", intent.name).maybeSingle();
  if (player) await sb.rpc("follow_player", { p_player: player.id, p_on: true }); // own player / limit: just land on the page
  redirect(tenhouPlayerPath(l, intent.name));
}
