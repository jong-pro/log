import "server-only";
import type { BigHand, BigHandClass } from "@anyriichi/shared";
import { supabaseServer } from "./supabase/server";
import type { LogLink } from "./tenhou-data";

export type FeedFilter = "all" | "events" | "big";
export const FEED_PAGE = 50;

export interface FeedParticipant {
  placement: number;
  name: string;
  player_id: number | null;
  result_pt: number;
  final_score: number | null;
  big_hand: BigHandClass | null;
  big_hands: BigHand[] | null;
  rank_before: number | null;
  rank_pt_delta: number | null;
  est_rank_after: number | null;
  rank_event: "promotion" | "demotion" | null;
}

export interface FeedGame {
  id: number;
  started_at: string;
  has_full_log: boolean;
  sources: string[];
  rulesets: { players: 3 | 4; length: "east" | "south"; lobby: string; speed: string; aka: boolean; kuitan: boolean };
  game_participants: FeedParticipant[];
  followed: number[]; // followed player ids in this game, finishing order
  links: Map<number, LogLink>; // visible log link per followed player
}

export interface Followed {
  player_id: number;
  platform: string;
  name: string;
  rank4: number | null;
  rank3: number | null;
}

export interface Feed {
  games: FeedGame[];
  follows: Followed[];
  next: string | null; // cursor for the next page
}

/** Cursor "<started_at>~<game id>" (keyset over started_at desc, id desc). */
export function parseCursor(raw: string | undefined): { before: string; game: number } | null {
  const m = raw?.match(/^(\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:?\d\d)?)~(\d+)$/);
  if (!m || Number.isNaN(Date.parse(m[1]!))) return null;
  return { before: m[1]!, game: Number(m[2]) };
}

/** The signed-in user's feed (D-068): followed players' games, newest first. Viewer-specific: never cached. */
export async function getFeed(filter: FeedFilter, cursor: { before: string; game: number } | null): Promise<Feed> {
  const sb = await supabaseServer();
  const [{ data: rows }, { data: follows }] = await Promise.all([
    sb.rpc("following_feed", {
      p_filter: filter, p_before: cursor?.before ?? null, p_before_game: cursor?.game ?? null, p_limit: FEED_PAGE + 1,
    }),
    sb.rpc("my_follows"),
  ]);
  const page = ((rows ?? []) as { game_id: number; started_at: string; followed: number[] }[]);
  const more = page.length > FEED_PAGE;
  const shown = page.slice(0, FEED_PAGE);
  if (shown.length === 0) return { games: [], follows: (follows ?? []) as Followed[], next: null };

  const { data: games } = await sb.from("games")
    .select("id,started_at,has_full_log,sources,rulesets!inner(players,length,lobby,speed,aka,kuitan),game_participants(placement,name,player_id,result_pt,final_score,big_hand,big_hands,rank_before,rank_pt_delta,est_rank_after,rank_event)")
    .in("id", shown.map((r) => r.game_id));
  const byId = new Map(((games ?? []) as unknown as Omit<FeedGame, "followed" | "links">[]).map((g) => [g.id, g]));

  // Log links per followed player (visibility depends on that player's owner and the viewer, D-051/D-057).
  const wanted = new Map<number, number[]>();
  for (const r of shown) {
    if (!byId.get(r.game_id)?.has_full_log) continue;
    for (const p of r.followed) wanted.set(p, [...(wanted.get(p) ?? []), r.game_id]);
  }
  const linkLists = await Promise.all([...wanted].map(([player, ids]) =>
    sb.rpc("tenhou_log_links", { p_player: player, p_game_ids: ids })
      .then((res) => ({ player, links: (res.data ?? []) as LogLink[] }))));
  const links = new Map<string, LogLink>(); // `${game}:${player}`
  for (const { player, links: ls } of linkLists) for (const l of ls) links.set(`${l.game_id}:${player}`, l);

  const out: FeedGame[] = [];
  for (const r of shown) {
    const g = byId.get(r.game_id);
    if (!g) continue;
    const m = new Map<number, LogLink>();
    for (const p of r.followed) {
      const l = links.get(`${r.game_id}:${p}`);
      if (l) m.set(p, l);
    }
    out.push({ ...g, followed: r.followed, links: m });
  }
  const last = shown[shown.length - 1]!;
  return { games: out, follows: (follows ?? []) as Followed[], next: more ? `${last.started_at}~${last.game_id}` : null };
}
