import { Suspense } from "react";
import Link from "next/link";
import { getDictionary, type Dictionary } from "../dictionaries";
import { getAccount, hasLinkedTenhou } from "@/lib/account";
import { supabaseServer } from "@/lib/supabase/server";
import { roomLabel } from "@/lib/room-label";
import { EXTENSION_STORE_URL } from "@/lib/extension";
import { RefreshWhilePending, SubmitBox } from "@/components/submit/submit-box";

type Problem = {
  log_id: string;
  submitted_at: string;
  status: "failed" | "rejected" | "not_in_game";
  reject_reason: string | null;
  started_at: string | null;
} & RoomFields;

interface RoomFields {
  players: 3 | 4 | null;
  length: "east" | "south" | null;
  lobby: string | null;
  speed: string | null;
}

type MissingGame = {
  game_id: number;
  started_at: string;
  name: string;
  placement: 1 | 2 | 3 | 4;
  result_pt: number;
  others: string[];
} & RoomFields;

interface Summary { submitted: number; stored: number; queued: number; problems: number }
interface Coverage { players: 3 | 4; games: number; full_games: number }

const PROBLEM_DAYS = 7; // D-079
const MISSING_DAYS = 14;
const MISSING_LIMIT = 20;

const pill = {
  failed: "bg-danger-soft text-danger-ink",
  rejected: "bg-orange-soft text-neg",
  not_in_game: "bg-warn-soft text-warn-ink",
};

function room(s: RoomFields, lang: string): string {
  if (!s.players) return "—";
  return roomLabel({ players: s.players, lobby: s.lobby ?? "", length: s.length ?? "", speed: s.speed }, lang);
}

const signed = (pt: number) => (pt > 0 ? `+${pt.toFixed(1)}` : pt.toFixed(1));

async function Content({ params, dict }: { params: PageProps<"/[lang]/submit">["params"]; dict: Dictionary }) {
  const { lang } = await params;
  const t = dict.submit;
  const account = await getAccount();
  if (!account) {
    return (
      <section className="flex max-w-[560px] flex-col gap-3 rounded-xl border border-line bg-card p-6">
        <p className="m-0 text-sm text-muted">{t.signInFirst}</p>
        <Link href={`/${lang}/signin?next=/${lang}/submit`} className="self-start rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent no-underline">
          {dict.nav.signIn}
        </Link>
      </section>
    );
  }
  const sb = await supabaseServer();
  const linked = hasLinkedTenhou(account);
  // Each call is bounded (counts, or a date window), so the page doesn't grow with the submission history (D-079).
  const [summaryRes, problemsRes, missingRes, coverageRes] = await Promise.all([
    sb.rpc("my_submission_summary"),
    sb.rpc("my_submission_problems", { p_days: PROBLEM_DAYS, p_limit: 50 }),
    linked ? sb.rpc("my_games_without_logs", { p_days: MISSING_DAYS, p_limit: MISSING_LIMIT }) : Promise.resolve({ data: [] }),
    linked ? sb.rpc("my_log_coverage") : Promise.resolve({ data: [] }),
  ]);
  const summary = ((summaryRes.data ?? [])[0] ?? { submitted: 0, stored: 0, queued: 0, problems: 0 }) as Summary;
  const problems = (problemsRes.data ?? []) as Problem[];
  const missing = (missingRes.data ?? []) as MissingGame[];
  const coverage = (coverageRes.data ?? []) as Coverage[];
  const fill = (str: string, n: number) => str.replace("{n}", String(n));
  const fmtDate = (d: string) =>
    new Date(d).toLocaleString(lang, { timeZone: "Asia/Tokyo", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="flex flex-wrap gap-5">
      <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-5">
        <section className="rounded-xl border border-line bg-card p-5 sm:px-6">
          <SubmitBox t={dict.welcome} linkHref={linked ? undefined : `/${lang}/settings#accounts`} />
        </section>

        <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5 sm:px-6">
          <h2 className="m-0 font-display text-lg font-semibold">{t.yours}</h2>
          <RefreshWhilePending pending={summary.queued > 0} />
          {summary.submitted === 0 ? (
            <p className="m-0 text-sm text-muted">{t.none}</p>
          ) : (
            <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-sm">
              <b className="tabular-nums">{fill(t.sumSubmitted, summary.submitted)}</b>
              <span className="tabular-nums text-muted">{fill(t.sumStored, summary.stored)}</span>
              {summary.queued > 0 && <span className="tabular-nums text-muted">{fill(t.sumQueued, summary.queued)}</span>}
              {summary.problems > 0 && <span className="tabular-nums text-warn-ink">{fill(t.sumProblems, summary.problems)}</span>}
            </p>
          )}
          {problems.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-sm font-semibold">
                <span aria-hidden="true">⚠ </span>{t.problemsTitle}
              </h3>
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
                    {problems.map((r) => (
                      <tr key={r.log_id} className="border-t border-line-soft">
                        <td className="p-2 whitespace-nowrap text-muted">{r.started_at ? fmtDate(r.started_at) : "—"}</td>
                        <td className="p-2 whitespace-nowrap">{room(r, lang)}</td>
                        <td className="max-w-[260px] truncate p-2 font-mono text-xs">{r.log_id}</td>
                        <td className="p-2">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${pill[r.status]}`}
                            title={r.status === "not_in_game" ? t.notInGameTip : undefined}>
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
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5 sm:px-6">
          <h2 className="m-0 font-display text-lg font-semibold">{t.missingTitle}</h2>
          {!linked ? (
            <p className="m-0 text-sm text-muted">
              {t.missingLinkFirst} <Link href={`/${lang}/settings#accounts`}>{t.linkCta}</Link>
            </p>
          ) : missing.length === 0 ? (
            <p className="m-0 text-sm text-muted">{t.missingNone}</p>
          ) : (
            <>
              <p className="m-0 text-sm text-muted">{t.missingIntro}</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-[13px]">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="p-2 font-semibold">{t.colGame}</th>
                      <th className="p-2 font-semibold">{t.colRoom}</th>
                      <th className="p-2 font-semibold">{t.colResult}</th>
                      <th className="p-2 font-semibold">{t.colPlayers}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {missing.map((g) => (
                      <tr key={g.game_id} className="border-t border-line-soft">
                        <td className="p-2 whitespace-nowrap text-muted">{fmtDate(g.started_at)}</td>
                        <td className="p-2 whitespace-nowrap">{room(g, lang)}</td>
                        <td className="p-2 whitespace-nowrap tabular-nums">
                          {dict.placement[String(g.placement) as keyof Dictionary["placement"]]} · {signed(Number(g.result_pt))}
                        </td>
                        <td className="p-2 text-muted">{g.others.join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <p className="m-0 text-xs text-muted">{t.timesJst}</p>
        </section>
      </div>

      <aside className="flex flex-[1_1_300px] flex-col gap-4">
        <section className="flex flex-col gap-2.5 rounded-xl border border-line bg-card p-5">
          <h2 className="m-0 font-display text-base font-semibold">{t.coverageTitle}</h2>
          {linked ? (
            coverage.length ? (
              coverage.map((c) => (
                <div key={c.players} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-sm">
                    <span>Tenhou {c.players === 4 ? dict.player.fourP : dict.player.threeP}</span>
                    <b className="tabular-nums">{c.full_games} / {c.games}</b>
                  </div>
                  <div className="h-2 overflow-hidden rounded bg-sunken">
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
        <section className="flex flex-col gap-2 rounded-xl bg-ink p-5 text-card">
          <h2 className="m-0 font-display text-base font-semibold">{t.extensionTitle}</h2>
          <p className="m-0 text-[13px] leading-relaxed text-faint-2">{t.extensionText}</p>
          <a href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer"
            className="self-start rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-on-accent no-underline">
            {t.extensionCta}
          </a>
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
