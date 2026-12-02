import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { bigHandLabel, describeBigHand, tenhouRankName } from "@anyriichi/shared";
import { getDictionary, type Dictionary } from "../dictionaries";
import { getAccount } from "@/lib/account";
import { getFeed, parseCursor, type FeedFilter, type FeedGame, type FeedParticipant } from "@/lib/following-data";
import { tenhouLogUrl } from "@/lib/tenhou-data";
import { roomLabel } from "@/lib/room-label";
import { FeedGames, type FeedView } from "@/components/feed-games";
import { FollowStar } from "@/components/follow-star";

type Search = PageProps<"/[lang]/following">["searchParams"];

const confirmed = (g: FeedGame) => g.sources.some((s) => s === "scb" || s === "scc");

/** Dan held during the game: exact from the log, else replayed for confirmed games (as on the player page, D-057). */
function danAt(p: FeedParticipant, g: FeedGame): number | null {
  if (p.rank_before !== null) return p.rank_before;
  if (!confirmed(g) || p.est_rank_after === null) return null;
  return p.est_rank_after + (p.rank_event === "promotion" ? -1 : p.rank_event === "demotion" ? 1 : 0);
}

async function Feed({ params, searchParams, dict }: { params: PageProps<"/[lang]/following">["params"]; searchParams: Search; dict: Dictionary }) {
  const { lang } = await params;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=/${lang}/following`);
  const filter: FeedFilter = one(sp.f) === "events" || one(sp.f) === "big" ? (one(sp.f) as FeedFilter) : "all";
  const cursor = parseCursor(one(sp.before));
  const feed = await getFeed(filter, cursor);
  const t = dict.follow;
  const hl = lang === "ja" ? "ja" : "en";
  const rankName = (r: number) => tenhouRankName(r, hl);
  const base = `/${lang}/following`;
  const href = (f: FeedFilter, before?: string) => {
    const q = new URLSearchParams();
    if (f !== "all") q.set("f", f);
    if (before) q.set("before", before);
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };

  if (feed.follows.length === 0) {
    return (
      <div className="flex max-w-[760px] flex-col items-center gap-3 rounded-xl border border-line bg-card p-8 text-center">
        <span className="text-[34px] text-[#D99A06]" aria-hidden="true">☆</span>
        <b className="text-base">{t.emptyTitle}</b>
        <span className="max-w-[460px] text-sm text-muted">{t.emptyBody}</span>
        <form action={`/${lang}/search`} className="mt-1.5 flex w-full max-w-[420px] gap-2">
          <input type="search" name="q" placeholder={t.searchPlaceholder} aria-label={t.searchPlaceholder}
            className="h-10 min-w-0 flex-1 rounded-lg border border-line-strong px-3 text-sm" />
          <button className="h-10 rounded-lg bg-accent px-4 font-semibold text-white hover:bg-accent-strong">{t.search}</button>
        </form>
      </div>
    );
  }

  const followedIds = new Set(feed.follows.map((f) => f.player_id));
  const rows: FeedView[] = feed.games.map((g) => {
    const players = [...g.game_participants].sort((a, b) => a.placement - b.placement);
    const followed = players.filter((p) => p.player_id !== null && followedIds.has(p.player_id));
    const link = followed.map((p) => g.links.get(p.player_id!)).find(Boolean);
    return {
      key: String(g.id),
      startedAt: g.started_at,
      room: roomLabel(g.rulesets, lang),
      players: players.map((p) => ({
        name: p.name, pt: Number(p.result_pt), score: p.final_score,
        big: p.big_hand ? { label: bigHandLabel(p.big_hand, hl), cls: p.big_hand, lines: (p.big_hands ?? []).map((h) => describeBigHand(h, hl)) } : null,
      })),
      followed: followed.map((p) => p.name),
      who: followed.map((p) => {
        const dan = danAt(p, g);
        const ev = confirmed(g) ? p.rank_event : null;
        return {
          name: p.name,
          rank: dan === null ? null : rankName(dan),
          pending: dan === null,
          delta: dan === null ? null : p.rank_pt_delta,
          event: ev,
          eventLabel: ev && p.est_rank_after !== null
            ? dict.games[ev === "promotion" ? "promotedTo" : "demotedTo"].replace("{rank}", rankName(p.est_rank_after))
            : null,
        };
      }),
      log: link ? { kind: "view", href: tenhouLogUrl(link) } : g.has_full_log ? { kind: "private" } : { kind: "none" },
    };
  });

  const chip = (f: FeedFilter, label: string, dot?: boolean) => (
    <Link href={href(f)} aria-current={filter === f ? "page" : undefined}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] no-underline ${filter === f ? "border-ink bg-ink font-semibold text-white" : "border-line-strong bg-card text-ink"}`}>
      {dot && <span className="h-2 w-2 rounded-full bg-[#F5C451] ring-1 ring-ink" aria-hidden="true" />}
      {label}
    </Link>
  );
  const gt = { ...dict.games, title: t.title, room: dict.player.room, date: dict.player.date, placement: dict.placement };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-bold">{t.title}</h1>
          <div className="flex flex-wrap gap-2">
            {chip("all", t.all)}
            {chip("events", t.events)}
            {chip("big", t.big, true)}
          </div>
        </div>
        <FeedGames rows={rows} lang={lang} gt={gt} empty={filter === "all" ? t.noGames : t.noFiltered}
          t={{ date: dict.player.date, room: dict.player.room, players: t.players, rank: t.rank, log: dict.games.log,
               minutesAgo: t.minutesAgo, justNow: t.justNow, today: t.today, yesterday: t.yesterday }} />
        <div className="flex justify-center gap-3">
          {cursor && <Link href={href(filter)} className="inline-flex h-8 items-center rounded-full border border-line-strong bg-card px-3 text-[13px] text-ink no-underline">{t.newest}</Link>}
          {feed.next && (
            <Link href={href(filter, feed.next)} className="inline-flex h-8 items-center rounded-full border border-line-strong bg-card px-3 text-[13px] text-ink no-underline">{t.older}</Link>
          )}
        </div>
        <p className="text-xs text-muted">{t.fresh}</p>
      </section>
      <aside className="flex flex-col gap-1 self-start rounded-xl border border-line bg-card p-4">
        <b className="px-2 pb-1.5 text-[13px] text-muted">
          {feed.follows.length === 1 ? t.youFollowOne : t.youFollow.replace("{n}", String(feed.follows.length))}
        </b>
        {feed.follows.map((f) => {
          const r = f.rank4 ?? f.rank3;
          return (
            <div key={f.player_id} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-ground">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/platforms/tenhou.png" alt="Tenhou" width={20} height={20} className="rounded-[5px]" />
              <Link href={`/${lang}/tenhou/${encodeURIComponent(f.name)}`} className="min-w-0 flex-1 truncate text-[13px] text-ink no-underline hover:underline">{f.name}</Link>
              {r !== null && <span className="text-xs text-muted">{rankName(r)}</span>}
              <FollowStar compact playerId={f.player_id} name={f.name} initial t={t} />
            </div>
          );
        })}
        <span className="px-2 pt-2 text-xs text-muted">{t.sideNote}</span>
      </aside>
    </div>
  );
}

export default async function FollowingPage({ params, searchParams }: PageProps<"/[lang]/following">) {
  const dict = await getDictionary();
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-muted">…</p>}>
        <Feed params={params} searchParams={searchParams} dict={dict} />
      </Suspense>
    </main>
  );
}
