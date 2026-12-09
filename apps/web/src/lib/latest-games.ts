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
 * views never query the database. Reads only the newest WINDOW rows by primary key (a bounded index walk) and keeps
 * those that started within a day: filtering on started_at in the query made Postgres walk the whole table whenever
 * fewer than 20 recent games existed (ingestion paused), hitting the statement timeout. Errors give an empty list
 * (the section is hidden) rather than failing the page or the build.
 */
const WINDOW = 200;

export async function getLatestGames(): Promise<LatestGame[]> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  try {
    const { data } = await rest<LatestGame[]>(
      `games?platform=eq.tenhou&order=id.desc&limit=${WINDOW}` +
        `&select=id,started_at,rulesets!inner(players,length,lobby,speed,aka,kuitan),game_participants(placement,name,result_pt,big_hand)`,
    );
    return data
      .filter((g) => new Date(g.started_at).toISOString() > since)
      .sort((a, b) => b.started_at.localeCompare(a.started_at) || b.id - a.id)
      .slice(0, 20);
  } catch (err) {
    console.error("latest games unavailable:", err);
    return [];
  }
}
