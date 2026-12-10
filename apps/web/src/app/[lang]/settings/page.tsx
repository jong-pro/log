import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { tenhouRankName } from "@anyriichi/shared";
import { getDictionary, type Dictionary } from "../dictionaries";
import { getAccount } from "@/lib/account";
import { supabaseServer } from "@/lib/supabase/server";
import { saveLogViewer, saveVisibility, unlinkTenhou } from "@/lib/actions/settings";
import { revokeExtension } from "@/lib/actions/extension";
import { saveHandleSettings } from "@/lib/actions/handle";
import { HANDLE_CHANGE_DAYS, handlePath } from "@/lib/handle";
import { HandleField } from "@/components/handle-field";
import { signOut } from "@/lib/actions/auth";
import { TenhouLink } from "@/components/welcome/tenhou-link";
import { getClaimIntent } from "@/lib/claim-intent-server";
import { Notice, primaryButton, secondaryButton } from "@/components/auth/ui";

interface TenhouLinkRow {
  player_id: number;
  name: string;
  status: "unverified" | "pending" | "verified" | "rejected";
  method: string | null;
  games: number;
  logs: number;
  rank4: number | null;
  rank3: number | null;
  rating: number | null;
}

const NEEDED_LOGS = 25; // D-011, D-022
const section = "flex scroll-mt-6 flex-col gap-3.5 rounded-xl border border-line bg-card p-5 sm:p-6";

async function Content({ params, searchParams, dict }: {
  params: PageProps<"/[lang]/settings">["params"];
  searchParams: PageProps<"/[lang]/settings">["searchParams"];
  dict: Dictionary;
}) {
  const [{ lang }, sp] = await Promise.all([params, searchParams]);
  const t = dict.settings;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=/${lang}/settings`);
  const sb = await supabaseServer();
  const intent = await getClaimIntent(account);
  const [{ data }, { data: extData }] = await Promise.all([sb.rpc("my_tenhou_links"), sb.rpc("my_extension_tokens")]);
  const extTokens = (extData ?? []) as { id: number; label: string | null; created_at: string; last_used_at: string | null }[];
  const fmtDate = (d: string) => new Date(d).toLocaleString(lang, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const links = (data ?? []) as TenhouLinkRow[];
  const vis = account.profile?.log_visibility ?? "public";
  const viewer = account.profile?.log_viewer ?? "kai";
  const rankLang = lang === "ja" ? "ja" : "en";
  const detailsOf = (link: TenhouLinkRow) => {
    const ranks = [link.rank4, link.rank3].filter((r): r is number => r !== null && r !== undefined)
      .map((r) => tenhouRankName(r, rankLang));
    return [...ranks, link.rating !== null ? `R${Math.round(Number(link.rating))}` : null,
      t.summary.replace("{games}", String(link.games)).replace("{logs}", String(link.logs))].filter(Boolean).join(" · ");
  };
  const provider = t.providers[account.provider as keyof Dictionary["settings"]["providers"]] ?? account.provider ?? "—";

  const handle = account.profile?.handle ?? null;
  const changedAt = account.profile?.handle_changed_at ? new Date(account.profile.handle_changed_at) : null;
  const nextChange = changedAt ? new Date(changedAt.getTime() + HANDLE_CHANGE_DAYS * 86400_000) : null;
  const fmtDay = (d: Date) => d.toLocaleDateString(lang, { month: "short", day: "numeric" });

  return (
    <div className="flex flex-col gap-5">
      <section id="profile" className={section}>
        <h2 className="m-0 font-display text-xl font-semibold">{dict.handle.profileTitle}</h2>
        <HandleField lang={lang} initial={handle ?? ""} current={handle} action={saveHandleSettings}
          submitLabel={t.save} t={{ ...dict.handle, saved: t.saved }} />
        {handle && (
          <p className="m-0 text-xs text-muted">
            {dict.handle.yourPage} <Link href={handlePath(lang, handle)}>log.jong.pro/@{handle}</Link>
            {changedAt && nextChange && nextChange > new Date() &&
              ` · ${dict.handle.nextChange.replace("{changed}", fmtDay(changedAt)).replace("{next}", fmtDay(nextChange))}`}
          </p>
        )}
      </section>

      <section id="accounts" className={section}>
        <div>
          <h2 className="m-0 font-display text-xl font-semibold">{t.accountsTitle}</h2>
          <p className="m-0 mt-1 text-sm text-muted">{t.accountsIntro}</p>
        </div>

        {links.map((link) => (
            <div key={link.player_id} className="flex flex-col gap-3 rounded-[10px] border border-line p-3.5">
              <div className="flex flex-wrap items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/platforms/tenhou.png" alt="Tenhou" className="h-9 w-9 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <b className="text-[15px]">
                    Tenhou · <Link href={`/${lang}/tenhou/${encodeURIComponent(link.name)}`} className="text-ink">{link.name}</Link>
                  </b>
                  <span className="text-[13px] text-muted">{detailsOf(link)}</span>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${link.status === "verified" ? "bg-accent-soft text-accent-strong" : "bg-warn-soft text-warn-ink"}`}>
                  {link.status === "verified" ? t.verified : t.verifying}
                </span>
                <details className="relative">
                  <summary className={`${secondaryButton} cursor-pointer list-none`}>{t.unlink}</summary>
                  <form action={unlinkTenhou} className="absolute right-0 z-10 mt-2 flex w-[280px] flex-col gap-2.5 rounded-lg border border-line bg-card p-3.5 text-sm shadow-md">
                    <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="player" value={link.player_id} />
                    <p className="m-0">{t.unlinkConfirm.replace("{name}", link.name)}</p>
                    <button className="self-start rounded-md bg-danger px-3 py-1.5 font-semibold text-white">{t.unlinkYes}</button>
                  </form>
                </details>
              </div>

              {link.status !== "verified" && (
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="flex flex-col gap-1.5 rounded-lg bg-ground p-3">
                    <b className="text-sm">{t.logsTitle}</b>
                    <div className="h-2 overflow-hidden rounded bg-sunken">
                      <div className="h-full bg-accent" style={{ width: `${Math.min(100, (100 * link.logs) / NEEDED_LOGS)}%` }} />
                    </div>
                    <span className="text-xs text-muted">{t.logsProgress.replace("{n}", String(Math.min(link.logs, NEEDED_LOGS)))}</span>
                    <Link href={`/${lang}/submit`} className="text-[13px] font-semibold">{t.submitMore}</Link>
                  </div>
                  <div className="flex flex-col gap-1.5 rounded-lg bg-ground p-3">
                    <b className="text-sm">{t.idTitle}</b>
                    <span className="text-xs text-muted">{t.idCaption}</span>
                    <details>
                      <summary className="cursor-pointer text-[13px] font-semibold text-accent">{t.idCta}</summary>
                      <div className="mt-2">
                        <TenhouLink lang={lang} t={dict.welcome} current={{ name: link.name, status: link.status }} />
                      </div>
                    </details>
                  </div>
                  <div className="flex flex-col gap-1.5 rounded-lg bg-ground p-3">
                    <b className="text-sm">{t.reviewTitle}</b>
                    <span className="text-xs text-muted">{t.reviewText}</span>
                  </div>
                </div>
              )}
            </div>
        ))}
        {links.length === 0 ? (
          <TenhouLink lang={lang} t={dict.welcome} current={null} intent={intent?.name} />
        ) : (
          <details open={!!intent} className="rounded-[10px] border border-dashed border-line-strong p-3.5">
            <summary className="cursor-pointer text-sm font-semibold text-accent">{t.addAnother}</summary>
            <p className="m-0 mt-1.5 text-xs text-muted">{t.addAnotherHint}</p>
            <div className="mt-3">
              <TenhouLink lang={lang} t={dict.welcome} current={null} intent={intent?.name} />
            </div>
          </details>
        )}

        <div className="flex items-center gap-2.5 rounded-[10px] border border-dashed border-line-strong p-3.5 text-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/platforms/mahjongsoul.png" alt="" className="h-8 w-8 rounded-lg opacity-60" />
          <span className="flex-1 text-sm"><b className="text-ink">{t.majsoul}</b><br /><span className="text-xs">{t.majsoulSoon}</span></span>
        </div>
      </section>

      <section id="privacy" className={section}>
        <div>
          <h2 className="m-0 font-display text-xl font-semibold">{t.privacyTitle}</h2>
          <p className="m-0 mt-1 text-sm text-muted">{t.privacyIntro}</p>
        </div>
        <form action={saveVisibility} className="flex flex-col gap-3">
          <input type="hidden" name="lang" value={lang} />
          <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
            <legend className="sr-only">{t.visLegend}</legend>
            {(["public", "private"] as const).map((v) => (
              <label key={v} className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-line p-3.5 has-[:checked]:border-accent has-[:checked]:bg-accent-wash">
                <input type="radio" name="visibility" value={v} defaultChecked={vis === v} className="mt-1 accent-accent" />
                <span className="text-sm">
                  <b>{t[v]}</b>
                  {v === "public" && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-strong">{t.publicDefault}</span>}
                  <br />
                  <span className="text-muted">{v === "public" ? t.publicDesc : t.privateDesc}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {vis === "public" && links.some((l) => l.status !== "verified") && <p className="m-0 text-xs text-muted">{t.publicNeedsVerified}</p>}
          <div className="flex items-center gap-3">
            <button className={primaryButton}>{t.save}</button>
            {sp.saved === "privacy" && <Notice tone="ok">{t.saved}</Notice>}
          </div>
        </form>
      </section>

      <section id="viewer" className={section}>
        <div>
          <h2 className="m-0 font-display text-xl font-semibold">{t.viewerTitle}</h2>
          <p className="m-0 mt-1 text-sm text-muted">{t.viewerIntro}</p>
        </div>
        <form action={saveLogViewer} className="flex flex-col gap-3">
          <input type="hidden" name="lang" value={lang} />
          <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
            <legend className="sr-only">{t.viewerLegend}</legend>
            {(["kai", "tenhou"] as const).map((v) => (
              <label key={v} className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-line p-3.5 has-[:checked]:border-accent has-[:checked]:bg-accent-wash">
                <input type="radio" name="viewer" value={v} defaultChecked={viewer === v} className="mt-1 accent-accent" />
                <span className="text-sm">
                  <b>{v === "kai" ? t.viewerKai : t.viewerTenhou}</b>
                  {v === "kai" && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-strong">{t.publicDefault}</span>}
                  <br />
                  <span className="text-muted">{v === "kai" ? t.viewerKaiDesc : t.viewerTenhouDesc}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex items-center gap-3">
            <button className={primaryButton}>{t.save}</button>
            {sp.saved === "viewer" && <Notice tone="ok">{t.saved}</Notice>}
          </div>
        </form>
      </section>

      <section id="signin" className={section}>
        <h2 className="m-0 font-display text-xl font-semibold">{t.signinTitle}</h2>
        <div className="flex flex-col gap-1 text-sm">
          <span>{t.signedInWith.replace("{provider}", provider)}{account.email ? ` · ${account.email}` : ""}</span>
          <span className="text-muted">{t.available}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {account.provider === "email" && (
            <Link href={`/${lang}/account/password`} className={`${secondaryButton} no-underline`}>{t.changePassword}</Link>
          )}
          <form action={signOut}>
            <input type="hidden" name="lang" value={lang} />
            <button className={secondaryButton}>{dict.auth.signOut}</button>
          </form>
        </div>
      </section>

      <section id="extension" className={section}>
        <h2 className="m-0 font-display text-xl font-semibold">{t.extensionTitle}</h2>
        <p className="m-0 text-sm text-muted">{t.extensionText}</p>
        {extTokens.length === 0 ? (
          <p className="m-0 text-sm text-muted">{t.extNone}</p>
        ) : (
          extTokens.map((x) => (
            <form key={x.id} action={revokeExtension} className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-sm">
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="id" value={x.id} />
              <span className="flex-1">
                {t.extRow.replace("{label}", x.label ?? "Chrome").replace("{created}", fmtDate(x.created_at))
                  .replace("{used}", x.last_used_at ? fmtDate(x.last_used_at) : t.extNever)}
              </span>
              <button className={secondaryButton}>{t.extDisconnect}</button>
            </form>
          ))
        )}
      </section>

      <section id="language" className={section}>
        <h2 className="m-0 font-display text-xl font-semibold">{t.languageTitle}</h2>
        <div className="flex gap-2.5">
          {([["en", "English"], ["ja", "日本語"]] as const).map(([l, label]) => (
            <Link key={l} href={`/${l}/settings`} aria-current={l === lang ? "true" : undefined}
              className={`rounded-lg border px-4 py-2 text-sm no-underline ${l === lang ? "border-accent bg-accent-soft font-semibold text-accent-strong" : "border-line-strong text-ink"}`}>
              {label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export default async function SettingsPage({ params, searchParams }: PageProps<"/[lang]/settings">) {
  const dict = await getDictionary();
  const t = dict.settings;
  return (
    <main className="mx-auto flex max-w-[1100px] flex-col gap-5 px-4 py-8 sm:px-6">
      <h1 className="m-0 font-display text-3xl font-bold">{t.title}</h1>
      <div className="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label={t.title} className="flex flex-wrap gap-1 md:sticky md:top-6 md:flex-col md:self-start">
          {(["profile", "accounts", "privacy", "signin", "extension", "language"] as const).map((k) => (
            <a key={k} href={`#${k}`} className="rounded-lg px-3 py-2 text-sm text-ink no-underline hover:bg-card">
              {t.nav[k]}
            </a>
          ))}
        </nav>
        <Suspense fallback={<div className="h-[640px] rounded-xl border border-line bg-card" />}>
          <Content params={params} searchParams={searchParams} dict={dict} />
        </Suspense>
      </div>
    </main>
  );
}
