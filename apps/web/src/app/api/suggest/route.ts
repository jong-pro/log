import { NextResponse, type NextRequest } from "next/server";
import { rest } from "@/lib/supabase-rest";

export interface Suggestion {
  name: string;
  games: number;
  lastSeen: string; // ISO
}

export const SUGGEST_LIMIT = 6;

/**
 * Search suggestions (D-072): up to 6 Tenhou players whose name starts with q, most recently active first.
 * Cached at Vercel's edge per query for 10 minutes, so popular prefixes never reach the database.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q || q.length > 32) return NextResponse.json([] as Suggestion[]);
  const { data } = await rest<{ name: string; games: number; last_seen_at: string }[]>(
    `rpc/suggest_tenhou_players?p_q=${encodeURIComponent(q)}&p_limit=${SUGGEST_LIMIT}`,
  );
  const body: Suggestion[] = data.map((r) => ({ name: r.name, games: Number(r.games), lastSeen: r.last_seen_at }));
  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=3600" },
  });
}
