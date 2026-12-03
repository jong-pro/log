import { lang } from "next/root-params";
import { bigHandLabel } from "@anyriichi/shared";
import { getDictionary } from "./dictionaries";
import { getLatestGames } from "@/lib/latest-games";
import { roomLabel } from "@/lib/room-label";
import { SearchBox } from "@/components/search-box";
import { LatestGames, type LatestRow } from "@/components/latest-games";

/** Home (D-072): search with suggestions, then the latest games. Static, regenerated with the cached feed. */
export default async function Home() {
  const dict = await getDictionary();
  const locale = await lang();
  const hl = locale === "ja" ? "ja" : "en";
  const games = await getLatestGames();
  const rows: LatestRow[] = games.map((g) => ({
    key: String(g.id),
    startedAt: g.started_at,
    room: roomLabel(g.rulesets, locale),
    players: [...g.game_participants].sort((a, b) => a.placement - b.placement).map((p) => ({
      name: p.name, pt: Number(p.result_pt), big: p.big_hand ? { label: bigHandLabel(p.big_hand, hl), cls: p.big_hand } : null,
    })),
  }));
  const h = dict.home;
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-10 px-6 py-12">
      <section className="grid items-start gap-8 lg:grid-cols-2 lg:gap-10">
        <div className="flex flex-col gap-3">
          <h1 className="m-0 font-display text-4xl font-bold tracking-tight sm:text-5xl">{h.headline}</h1>
          <p className="m-0 max-w-2xl text-lg text-muted">{h.sub}</p>
        </div>
        <div className="flex flex-col gap-2 lg:pt-2">
          <SearchBox lang={locale} t={{ label: h.searchLabel, placeholder: h.searchPlaceholder, submit: h.searchSubmit,
            all: h.suggestAll, games: h.suggestGames, lastPlayed: h.suggestLastPlayed }} />
          <p className="m-0 text-sm text-muted">{h.comingSoon}</p>
        </div>
      </section>
      {rows.length > 0 && (
        <LatestGames rows={rows} lang={locale} t={{ title: h.latestTitle, source: h.latestSource, note: h.latestNote,
          jst: dict.games.jst, guest: dict.games.guest, minutesAgo: dict.follow.minutesAgo, justNow: dict.follow.justNow,
          today: dict.follow.today, yesterday: dict.follow.yesterday }} />
      )}
    </main>
  );
}
