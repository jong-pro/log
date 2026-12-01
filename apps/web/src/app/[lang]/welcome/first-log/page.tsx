import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { getAccount, hasLinkedTenhou } from "@/lib/account";
import { Card, NarrowPage } from "@/components/auth/ui";
import { Progress } from "@/components/welcome/progress";
import { FirstLogStep } from "@/components/welcome/first-log-step";

async function Step({ params, dict }: { params: PageProps<"/[lang]/welcome/first-log">["params"]; dict: Dictionary }) {
  const { lang } = await params;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=/${lang}/welcome/first-log`);
  const t = dict.welcome;
  return (
    <Card>
      <div>
        <h1 className="mb-1 font-display text-xl font-bold">{t.firstLogTitle}</h1>
        <p className="m-0 text-sm text-muted">{t.firstLogIntro}</p>
      </div>
      <FirstLogStep lang={lang} t={t} linkHref={hasLinkedTenhou(account) ? undefined : `/${lang}/welcome/link`} />
    </Card>
  );
}

export default async function FirstLogPage({ params }: PageProps<"/[lang]/welcome/first-log">) {
  const dict = await getDictionary();
  return (
    <NarrowPage width="max-w-[640px]">
      <Progress step={4} label={dict.welcome.progress} />
      <Suspense fallback={<div className="h-[420px] rounded-xl border border-line bg-card" />}>
        <Step params={params} dict={dict} />
      </Suspense>
      <p className="m-0 text-center text-xs text-muted">{dict.welcome.later}</p>
    </NarrowPage>
  );
}
