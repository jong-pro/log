import "server-only";
import { cacheLife } from "next/cache";
import type { BigHandClass } from "@anyriichi/shared";
import { rest } from "./supabase-rest";

export interface LatestGame {
  id: number;
  started_at: string;
  rulesets: { players: 3 | 4; length: "east" | "south"; lobby: string; speed: string; aka: boolean; kuitan: boolean };
  game_participants: { placement: number; name: string; result_pt: number; big_hand: BigHandClass | null }[];
}

/**
 * The 20 newest ingested games for the home page (D-072). Cached and regenerated at most every 5 minutes, so page
 * views never query the database; the query walks the primary key backwards (~30 ms). Games that started more than
 * a day ago (an archive catch-up's late additions) are skipped.
 */
export async function getLatestGames(): Promise<LatestGame[]> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data } = await rest<LatestGame[]>(
    `games?platform=eq.tenhou&started_at=gt.${encodeURIComponent(since)}&order=id.desc&limit=20` +
      `&select=id,started_at,rulesets!inner(players,length,lobby,speed,aka,kuitan),game_participants(placement,name,result_pt,big_hand)`,
  );
  return [...data].sort((a, b) => b.started_at.localeCompare(a.started_at) || b.id - a.id);
}
