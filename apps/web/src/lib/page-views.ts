import "server-only";
import { after } from "next/server";
import { headers } from "next/headers";

const BOT = /bot|crawl|spider|slurp|preview|headless|monitor|curl|wget|python|go-http|node-fetch|axios|lighthouse/i;

/**
 * Counts a player page view (D-071) after the response is sent: one counter per player per JST day, nothing
 * about the visitor is stored. Skips obvious bots and prefetches. Call from the dynamic part of the page.
 */
export async function countPlayerView(playerId: number): Promise<void> {
  const h = await headers();
  const ua = h.get("user-agent") ?? "";
  if (!ua || BOT.test(ua) || h.get("next-router-prefetch") || h.get("purpose") === "prefetch") return;
  after(async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    await fetch(`${url}/rest/v1/rpc/record_player_view`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_player: playerId }),
    }).catch(() => {}); // best effort
  });
}
