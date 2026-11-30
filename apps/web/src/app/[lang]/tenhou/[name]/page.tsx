import { Suspense } from "react";
import { tenhouRankName } from "@anyriichi/shared";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { getTenhouPlayer, isConfirmed, type GameRow } from "@/lib/tenhou-data";
import { PlacementBar } from "@/components/placement-bar";
import { PlayerStats } from "@/components/player-stats";
import { isTenhouGuest } from "@/lib/tenhou-guest";
import { RoomFilterBar } from "@/components/room-filter";
import { RecentGames, type GameView } from "@/components/recent-games";


function room(r: GameRow["games"]["rulesets"], dict: Dictionary): string {
  const players = r.players === 4 ? dict.player.fourP : dict.player.threeP;
  const lobby = dict.lobby[r.lobby as keyof Dictionary["lobby"]] ?? r.lobby;
  const length = r.length === "south" ? dict.player.south : dict.player.east;
  return `${players} ${lobby} ${length}${r.speed !== "normal" ? ` (${dict.player.fast})` : ""}`;
}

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
  // Tenhou tracks 3p and 4p ranks separately; show the latest replayed rank (and pt range) per mode.
  const latestRank = (players: number) => {
    const g = data.latestRank.find((g) => g.games.rulesets.players === players);
    if (!g || g.est_rank_after === null) return null;
    const pt =
      g.est_pt_min === null || g.est_pt_max === null
        ? ""
        : g.est_pt_min === g.est_pt_max
          ? dict.player.ptExact.replace("{pt}", String(g.est_pt_min))
          : dict.player.ptRange.replace("{min}", String(g.est_pt_min)).replace("{max}", String(g.est_pt_max));
    return { rank: g.est_rank_after, pt };
  };
  const rankName = (r: number) => tenhouRankName(r, lang === "ja" ? "ja" : "en");
  const ptText = (g: GameRow) =>
    g.est_pt_min === null || g.est_pt_max === null
      ? ""
      : g.est_pt_min === g.est_pt_max
        ? dict.player.ptExact.replace("{pt}", String(g.est_pt_min))
        : dict.player.ptRange.replace("{min}", String(g.est_pt_min)).replace("{max}", String(g.est_pt_max));
  const view = (g: GameRow): GameView => ({
    key: `${g.games.started_at}-${g.placement}`,
    startedAt: g.games.started_at,
    room: room(g.games.rulesets, dict),
    placement: g.placement,
    players: [...g.games.game_participants]
      .sort((a, b) => a.placement - b.placement)
      .map((p) => ({ name: p.name, pt: Number(p.result_pt), score: p.final_score })),
    pending: !isConfirmed(g),
    rank: !isConfirmed(g) || g.est_rank_after === null ? null : [rankName(g.est_rank_after), ptText(g)].filter(Boolean).join(" · "),
    delta: isConfirmed(g) ? g.rank_pt_delta : null,
    event: isConfirmed(g) ? g.rank_event : null,
    eventLabel: isConfirmed(g) && g.rank_event && g.est_rank_after !== null
      ? dict.games[g.rank_event === "promotion" ? "promotedTo" : "demotedTo"].replace("{rank}", rankName(g.est_rank_after))
      : null,
  });
  const since = new Date(data.player.first_seen_at).toLocaleDateString(lang, { timeZone: "Asia/Tokyo" });
  const placeLabels = (n: number) => ["1", "2", "3", "4"].slice(0, n).map((k) => dict.placement[k as "1"]);
  return (
    <>
      <header className="flex flex-wrap items-baseline gap-3">
        <h1 className="font-display text-3xl font-bold">{data.player.display_name}</h1>
        <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-strong">Tenhou</span>
      </header>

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
                    {rank.pt && ` · ${rank.pt}`}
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
        <RecentGames recent={data.recent.map(view)} events={data.events.map(view)} me={data.player.display_name} lang={lang}
          t={{ ...dict.games, title: dict.player.recent, room: dict.player.room, date: dict.player.date, place: dict.player.place, placement: dict.placement }} />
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
