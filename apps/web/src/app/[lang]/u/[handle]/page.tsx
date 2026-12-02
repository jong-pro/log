import { Suspense } from "react";
import Link from "next/link";
import { tenhouRankName } from "@anyriichi/shared";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { supabaseServer } from "@/lib/supabase/server";
import { getTenhouPlayer } from "@/lib/tenhou-data";

interface Row { handle: string; joined: string; is_me: boolean; platform: string | null; player_name: string | null; claim_status: string | null }

/** /@handle (rewritten here, D-062): identity and linked platform accounts. Combined stats come with Mahjong Soul. */
async function Profile({ params, dict }: { params: PageProps<"/[lang]/u/[handle]">["params"]; dict: Dictionary }) {
  const { lang, handle } = await params;
  const t = dict.handle;
  const sb = await supabaseServer();
  const { data } = await sb.rpc("profile_by_handle", { p_handle: decodeURIComponent(handle) });
  const rows = (data ?? []) as Row[];
  const me = rows[0];
  if (!me) {
    return <p className="text-muted">{t.notFound.replace("{handle}", decodeURIComponent(handle))}</p>;
  }
  const tenhou = rows.find((r) => r.platform === "tenhou" && r.player_name);
  const player = tenhou ? await getTenhouPlayer(tenhou.player_name!) : null;
  const mode = player?.modes[0];
  const avg = mode ? mode.placements.reduce((s, c, i) => s + c * (i + 1), 0) / mode.games : null;
  const rank = player?.latestRank.find((g) => g.games.rulesets.players === mode?.players)?.est_rank_after ?? null;
  const verified = tenhou?.claim_status === "verified";
  const joined = new Date(me.joined).toLocaleDateString(lang, { year: "numeric", month: "short" });
  return (
    <>
      <header className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-accent font-display text-[26px] font-bold text-on-accent">
          {me.handle[0]!.toUpperCase()}
        </span>
        <div>
          <h1 className="m-0 font-display text-3xl font-bold">@{me.handle}</h1>
          <span className="text-sm text-muted">{t.joined.replace("{date}", joined)}</span>
        </div>
      </header>
      <div className="grid gap-3.5 md:grid-cols-2">
        {tenhou ? (
          <Link href={`/${lang}/tenhou/${encodeURIComponent(tenhou.player_name!)}`}
            className="flex items-center gap-3 rounded-xl border border-line bg-card p-4 text-ink no-underline hover:border-line-strong">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/platforms/tenhou.png" alt="Tenhou" className="h-10 w-10 rounded-[10px]" />
            <span className="flex-1">
              <b>Tenhou · {tenhou.player_name}</b>
              <br />
              <span className="text-[13px] text-muted">
                {[rank !== null ? tenhouRankName(rank, lang === "ja" ? "ja" : "en") : null,
                  mode ? t.games.replace("{n}", String(mode.games)) : null,
                  avg !== null ? t.avgPlace.replace("{n}", avg.toFixed(2)) : null].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${verified ? "bg-accent-soft text-accent-strong" : "bg-warn-soft text-warn-ink"}`}>
              {verified ? dict.settings.verified : dict.settings.verifying}
            </span>
          </Link>
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong p-4 text-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/platforms/tenhou.png" alt="" className="h-10 w-10 rounded-[10px] opacity-60" />
            <span className="flex-1"><b className="text-ink">Tenhou</b><br /><span className="text-[13px]">{t.notLinked}</span></span>
            {me.is_me && <Link href={`/${lang}/settings#accounts`} className="text-sm font-semibold">{t.link}</Link>}
          </div>
        )}
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong p-4 text-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/platforms/mahjongsoul.png" alt="" className="h-10 w-10 rounded-[10px] opacity-60" />
          <span className="flex-1"><b className="text-ink">{dict.settings.majsoul}</b><br /><span className="text-[13px]">{t.notLinked}</span></span>
        </div>
      </div>
    </>
  );
}

export default async function UserPage({ params }: PageProps<"/[lang]/u/[handle]">) {
  const dict = await getDictionary();
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-6 py-10">
      <Suspense fallback={<div className="h-[200px]" />}>
        <Profile params={params} dict={dict} />
      </Suspense>
    </main>
  );
}
