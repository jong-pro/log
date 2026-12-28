import { Suspense } from "react";
import Link from "next/link";
import { bigHandLabel, describeBigHand, tenhouRankName } from "@anyriichi/shared";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { danAtGame, getTenhouPlayer, isConfirmed, tenhouLogUrl, type GameRow, type LogLink } from "@/lib/tenhou-data";
import { getAccount } from "@/lib/account";
import { supabaseServer } from "@/lib/supabase/server";
import { PlacementBar } from "@/components/placement-bar";
import { PlayerStats } from "@/components/player-stats";
import { isTenhouGuest } from "@/lib/tenhou-guest";
import { RoomFilterBar } from "@/components/room-filter";
import { RecentGames, type GameView } from "@/components/recent-games";
import { roomLabel } from "@/lib/room-label";
import { ClaimBanner } from "@/components/claim-banner";
import { FollowStar } from "@/components/follow-star";
import { countPlayerView } from "@/lib/page-views";


const signed = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));

type Search = PageProps<"/[lang]/tenhou/[name]">["searchParams"];
const LOBBIES = ["ippan", "joukyuu", "tokujou", "houou"];

async function Player({ params, searchParams, dict }: {
  params: PageProps<"/[lang]/tenhou/[name]">["params"];
  searchParams: Search;
  dict: Dictionary;
}) {
  const { lang, name } = await params;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const lobby = LOBBIES.includes(one(sp.room) ?? "") ? one(sp.room) : undefined;
  const length = one(sp.length) === "east" || one(sp.length) === "south" ? (one(sp.length) as "east" | "south") : undefined;
  const decoded = decodeURIComponent(name);
  if (isTenhouGuest(decoded)) {
    return (
      <>
        <h1 className="font-display text-3xl font-bold">{decoded}</h1>
        <p className="text-muted">{dict.player.guest}</p>
      </>
    );
  }
  const data = await getTenhouPlayer(decoded, { lobby, length });
  if (!data) {
    return (
      <>
        <h1 className="font-display text-3xl font-bold">{decoded}</h1>
        <p className="text-muted">{dict.player.notFound}</p>
      </>
    );
  }
  // Tenhou tracks 3p and 4p ranks separately; show the latest replayed dan per mode (no pt totals, D-057).
  const latestRank = (players: number) => {
    const g = data.latestRank.find((g) => g.games.rulesets.players === players);
    return g && g.est_rank_after !== null ? { rank: g.est_rank_after } : null;
  };
  const rankName = (r: number) => tenhouRankName(r, lang === "ja" ? "ja" : "en");
  // Log links depend on the viewer (visibility D-051/D-057), so they are fetched per request, uncached.
  const shown = [...data.recent, ...data.events, ...data.bigHands];
  const withLog = [...new Set(shown.filter((g) => g.games.has_full_log).map((g) => g.game_id))];
  const [account, links, following] = await Promise.all([
    getAccount(),
    withLog.length
      ? supabaseServer().then((sb) => sb.rpc("tenhou_log_links", { p_player: data.player.id, p_game_ids: withLog }))
        .then((r) => (r.data ?? []) as LogLink[])
      : Promise.resolve([] as LogLink[]),
    // RLS: only the viewer's own follows are readable (D-068); signed out there are none, so don't ask (D-082).
    getAccount().then(async (viewer) => {
      if (!viewer) return false;
      const sb = await supabaseServer();
      const { data: rows } = await sb.from("player_follows").select("player_id").eq("player_id", data.player.id);
      return (rows ?? []).length > 0;
    }),
  ]);
  await countPlayerView(data.player.id);
  const linkByGame = new Map(links.map((l) => [l.game_id, l]));
  const isOwner = !!account?.tenhouAll.some((c) => c.playerId === data.player.id);
  const logOf = (g: GameRow): GameView["log"] => {
    const l = linkByGame.get(g.game_id);
    if (l) return { kind: "view", href: tenhouLogUrl(l, account?.profile?.log_viewer) };
    if (g.games.has_full_log) return { kind: "private" };
    return { kind: "none", submitHref: isOwner ? `/${lang}/submit` : undefined };
  };
  const hl = lang === "ja" ? "ja" : "en";
  const view = (g: GameRow): GameView => {
    const dan = danAtGame(g);
    return {
      key: String(g.game_id),
      startedAt: g.games.started_at,
      room: roomLabel(g.games.rulesets, lang),
      placement: g.placement,
      players: [...g.games.game_participants]
        .sort((a, b) => a.placement - b.placement)
        .map((p) => ({
          name: p.name, pt: Number(p.result_pt), score: p.final_score,
          big: p.big_hand
            ? { label: bigHandLabel(p.big_hand, hl), cls: p.big_hand, lines: (p.big_hands ?? []).map((h) => describeBigHand(h, hl)) }
            : null,
        })),
      pending: dan === null,
      rank: dan === null ? null : rankName(dan),
      delta: dan === null ? null : g.rank_pt_delta,
      event: isConfirmed(g) ? g.rank_event : null,
      eventLabel: isConfirmed(g) && g.rank_event && g.est_rank_after !== null
        ? dict.games[g.rank_event === "promotion" ? "promotedTo" : "demotedTo"].replace("{rank}", rankName(g.est_rank_after))
        : null,
      log: logOf(g),
    };
  };
  const since = new Date(data.player.first_seen_at).toLocaleDateString(lang, { timeZone: "Asia/Tokyo" });
  const placeLabels = (n: number) => ["1", "2", "3", "4"].slice(0, n).map((k) => dict.placement[k as "1"]);
  return (
    <>
      <header className="flex flex-wrap items-baseline gap-3">
        <h1 className="font-display text-3xl font-bold">{data.player.display_name}</h1>
        <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-strong">Tenhou</span>
        {data.handle && <Link href={`/${lang}/@${data.handle}`} className="text-sm font-semibold text-muted no-underline hover:text-ink">@{data.handle}</Link>}
        {!isOwner && (
          <span className="ml-auto self-center">
            <FollowStar key={data.player.id} playerId={data.player.id} name={data.player.display_name} initial={following} t={dict.follow}
              signInHref={account ? undefined : `/${lang}/follow/tenhou/${encodeURIComponent(data.player.display_name)}`} />
          </span>
        )}
      </header>
      {!data.verifiedOwner && !isOwner && (
        <ClaimBanner href={`/${lang}/claim/tenhou/${encodeURIComponent(data.player.display_name)}`} playerId={data.player.id}
          t={{ ...dict.claim, cta: dict.claim.cta.replace("{name}", data.player.display_name) }} />
      )}

      <RoomFilterBar
        base={`/${lang}/tenhou/${encodeURIComponent(decoded)}`}
        lobby={lobby}
        length={length}
        lobbies={data.lobbies}
        lengths={data.lengths}
        dict={dict}
      />
      {data.modes.length === 0 && <p className="m-0 text-sm text-muted">{dict.filter.noGames}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        {data.modes.map((m) => {
          const avgPlace = m.placements.reduce((s, c, i) => s + c * (i + 1), 0) / m.games;
          const rank = latestRank(m.players);
          return (
            <section key={m.players} className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5">
              <h2 className="flex items-baseline gap-2 font-display text-lg font-semibold">
                {m.players === 4 ? dict.player.fourP : dict.player.threeP}
                {rank && (
                  <span className="text-sm font-normal text-muted">
                    {tenhouRankName(rank.rank, lang === "ja" ? "ja" : "en")}
                  </span>
                )}
              </h2>
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div><dt className="text-muted">{dict.player.games}</dt><dd className="text-xl font-semibold">{m.games}</dd></div>
                <div><dt className="text-muted">{dict.player.avgPlacement}</dt><dd className="text-xl font-semibold">{avgPlace.toFixed(2)}</dd></div>
                <div><dt className="text-muted">{dict.player.avgPt}</dt><dd className="text-xl font-semibold">{signed(m.totalPt / m.games)}</dd></div>
              </dl>
              <PlacementBar rates={m.placements.map((c) => (100 * c) / m.games)} labels={placeLabels(m.players)} />
            </section>
          );
        })}
      </div>

      {data.stats.length > 0 && (
        <PlayerStats stats={data.stats} t={dict.stats} lang={lang} submitHref={`/${lang}/submit`}
          modeLabel={{ 3: dict.player.threeP, 4: dict.player.fourP }} />
      )}

      <section className="flex flex-col gap-3">
        <RecentGames recent={data.recent.map(view)} events={data.events.map(view)} bigs={data.bigHands.map(view)} me={data.player.display_name} lang={lang}
          t={{ ...dict.games, title: dict.player.recent, room: dict.player.room, date: dict.player.date, placement: dict.placement }} />
        <p className="text-xs text-muted">{dict.player.rankEstimated}</p>
        <p className="text-xs text-muted">{dict.player.sample.replace("{n}", String(data.sampled)).replace("{since}", since)}</p>
      </section>
    </>
  );
}

export default async function TenhouPlayerPage({ params, searchParams }: PageProps<"/[lang]/tenhou/[name]">) {
  const dict = await getDictionary();
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-muted">…</p>}>
        <Player params={params} searchParams={searchParams} dict={dict} />
      </Suspense>
    </main>
  );
}
