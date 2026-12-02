import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { getAccount } from "@/lib/account";
import { getClaimIntent } from "@/lib/claim-intent-server";
import { Card, NarrowPage, primaryButton } from "@/components/auth/ui";
import { Progress } from "@/components/welcome/progress";
import { TenhouLink } from "@/components/welcome/tenhou-link";

async function Step({ params, dict }: { params: PageProps<"/[lang]/welcome/link">["params"]; dict: Dictionary }) {
  const { lang } = await params;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=/${lang}/welcome/link`);
  const t = dict.welcome;
  const intent = await getClaimIntent(account);
  return (
    <Card>
      <div>
        <h1 className="mb-1 font-display text-xl font-bold">{t.linkTitle}</h1>
        <p className="m-0 text-sm text-muted">{t.linkIntro}</p>
      </div>
      <TenhouLink lang={lang} t={t} current={account.tenhou} intent={intent?.name} />
      <div className="flex items-center gap-2.5 rounded-[10px] border border-dashed border-line-strong p-3.5 text-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/platforms/mahjongsoul.png" alt="" className="h-8 w-8 rounded-lg opacity-60" />
        <span className="flex-1 text-sm"><b className="text-ink">{t.majsoul}</b><br /><span className="text-xs">{t.majsoulSoon}</span></span>
      </div>
      <div className="flex items-center justify-between">
        <Link href={`/${lang}/welcome/privacy`} className="text-[13px] text-accent">{t.skip}</Link>
        <Link href={`/${lang}/welcome/privacy`} className={`${primaryButton} flex items-center no-underline`}>{t.continue}</Link>
      </div>
    </Card>
  );
}

export default async function LinkStep({ params }: PageProps<"/[lang]/welcome/link">) {
  const dict = await getDictionary();
  return (
    <NarrowPage>
      <Progress step={2} label={dict.welcome.progress} />
      <Suspense fallback={<div className="h-[420px] rounded-xl border border-line bg-card" />}>
        <Step params={params} dict={dict} />
      </Suspense>
    </NarrowPage>
  );
}
