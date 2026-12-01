import { Suspense } from "react";
import Link from "next/link";
import { getDictionary, type Dictionary } from "../dictionaries";
import { getAccount, hasLinkedTenhou } from "@/lib/account";
import { supabaseServer } from "@/lib/supabase/server";
import { rest } from "@/lib/supabase-rest";
import type { DetailedStats } from "@/lib/tenhou-data";
import { RefreshWhilePending, SubmitBox } from "@/components/submit/submit-box";

interface Submission {
  log_id: string;
  submitted_at: string;
  status: "queued" | "stored" | "failed" | "rejected" | "not_in_game";
  reject_reason: string | null;
  game_id: number | null;
  started_at: string | null;
  players: 3 | 4 | null;
  length: "east" | "south" | null;
  lobby: string | null;
  speed: string | null;
}

const pill = {
  queued: "bg-[#F1F1EC] text-muted",
  stored: "bg-accent-soft text-accent-strong",
  failed: "bg-[#FEF2F2] text-[#991B1B]",
  rejected: "bg-[#FFF1E6] text-[#9A3412]",
  not_in_game: "bg-[#FFF4D6] text-[#7A5300]",
};

function room(s: Submission, dict: Dictionary): string {
  if (!s.players) return "—";
  const lobby = dict.lobby[s.lobby as keyof Dictionary["lobby"]] ?? s.lobby;
  const length = s.length === "south" ? dict.player.south : dict.player.east;
  return `${s.players === 4 ? dict.player.fourP : dict.player.threeP} ${lobby} ${length}${s.speed && s.speed !== "normal" ? ` (${dict.player.fast})` : ""}`;
}

async function Content({ params, dict }: { params: PageProps<"/[lang]/submit">["params"]; dict: Dictionary }) {
  const { lang } = await params;
  const t = dict.submit;
  const account = await getAccount();
  if (!account) {
    return (
      <section className="flex max-w-[560px] flex-col gap-3 rounded-xl border border-line bg-card p-6">
        <p className="m-0 text-sm text-muted">{t.signInFirst}</p>
        <Link href={`/${lang}/signin?next=/${lang}/submit`} className="self-start rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white no-underline">
          {dict.nav.signIn}
        </Link>
      </section>
    );
  }
  const sb = await supabaseServer();
  const [{ data: subs }, coverage] = await Promise.all([
    sb.rpc("my_log_submissions", { p_limit: 100 }),
    account.tenhou
      ? rest<DetailedStats[]>(`rpc/tenhou_player_stats?p_player=${account.tenhou.playerId}`).then((r) => r.data)
      : Promise.resolve([] as DetailedStats[]),
  ]);
  const rows = (subs ?? []) as Submission[];
  const fmtDate = (d: string) =>
    new Date(d).toLocaleString(lang, { timeZone: "Asia/Tokyo", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="flex flex-wrap gap-5">
      <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-5">
        <section className="rounded-xl border border-line bg-card p-5 sm:px-6">
          <SubmitBox t={dict.welcome} linkHref={hasLinkedTenhou(account) ? undefined : `/${lang}/settings#accounts`} />
        </section>

        <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5 sm:px-6">
          <h2 className="m-0 font-display text-lg font-semibold">{t.yours}</h2>
          <RefreshWhilePending pending={rows.some((r) => r.status === "queued")} />
          {rows.length === 0 ? (
            <p className="m-0 text-sm text-muted">{t.none}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-[13px]">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="p-2 font-semibold">{t.colGame}</th>
                    <th className="p-2 font-semibold">{t.colRoom}</th>
                    <th className="p-2 font-semibold">{t.colLog}</th>
                    <th className="p-2 font-semibold">{t.colStatus}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.log_id} className="border-t border-[#F0F0EC]">
                      <td className="p-2 whitespace-nowrap text-muted">{r.started_at ? fmtDate(r.started_at) : "—"}</td>
                      <td className="p-2 whitespace-nowrap">{room(r, dict)}</td>
                      <td className="max-w-[260px] truncate p-2 font-mono text-xs">{r.log_id}</td>
                      <td className="p-2">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${pill[r.status]}`}
                          title={r.status === "not_in_game" ? t.notInGameTip : undefined}>
                          {r.status === "not_in_game" && <span aria-hidden="true">⚠ </span>}
                          {r.status === "rejected"
                            ? (t.reasons[r.reject_reason as keyof Dictionary["submit"]["reasons"]] ?? t.status.rejected)
                            : t.status[r.status]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="m-0 text-xs text-muted">{t.timesJst}</p>
        </section>
      </div>

      <aside className="flex flex-[1_1_300px] flex-col gap-4">
        <section className="flex flex-col gap-2.5 rounded-xl border border-line bg-card p-5">
          <h2 className="m-0 font-display text-base font-semibold">{t.coverageTitle}</h2>
          {account.tenhou ? (
            coverage.length ? (
              coverage.map((c) => (
                <div key={c.players} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-sm">
                    <span>Tenhou {c.players === 4 ? dict.player.fourP : dict.player.threeP}</span>
                    <b className="tabular-nums">{c.full_games} / {c.games}</b>
                  </div>
                  <div className="h-2 overflow-hidden rounded bg-[#EEEEEA]">
                    <div className="h-full bg-accent" style={{ width: `${(100 * c.full_games) / Math.max(c.games, 1)}%` }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="m-0 text-sm text-muted">{t.noGames}</p>
            )
          ) : (
            <p className="m-0 text-sm text-muted">
              {t.linkFirst} <Link href={`/${lang}/welcome/link`}>{t.linkCta}</Link>
            </p>
          )}
          <p className="m-0 text-xs text-muted">{t.coverageNote}</p>
        </section>
        <section className="flex flex-col gap-2 rounded-xl bg-ink p-5 text-white">
          <h2 className="m-0 font-display text-base font-semibold">{t.extensionTitle}</h2>
          <p className="m-0 text-[13px] leading-relaxed text-[#D4D6DB]">{t.extensionText}</p>
        </section>
      </aside>
    </div>
  );
}

export default async function SubmitPage({ params }: PageProps<"/[lang]/submit">) {
  const dict = await getDictionary();
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-5 px-4 py-8 sm:px-6">
      <div>
        <h1 className="mb-1.5 font-display text-3xl font-bold">{dict.submit.title}</h1>
        <p className="m-0 max-w-[780px] text-[15px] text-muted">{dict.submit.intro}</p>
      </div>
      <Suspense fallback={<div className="h-[420px] rounded-xl border border-line bg-card" />}>
        <Content params={params} dict={dict} />
      </Suspense>
    </main>
  );
}
