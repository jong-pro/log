import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { getAccount } from "@/lib/account";
import { savePrivacy } from "@/lib/actions/onboarding";
import { Card, NarrowPage, primaryButton } from "@/components/auth/ui";
import { Progress } from "@/components/welcome/progress";

async function Step({ params, dict }: { params: PageProps<"/[lang]/welcome/privacy">["params"]; dict: Dictionary }) {
  const { lang } = await params;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=/${lang}/welcome/privacy`);
  const t = dict.welcome;
  const current = account.profile?.log_visibility ?? "public";
  const option = (value: "public" | "private", title: string, desc: string, badge?: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-line px-3.5 py-3 has-[:checked]:border-accent has-[:checked]:bg-accent-wash">
      <input type="radio" name="visibility" value={value} defaultChecked={current === value} className="mt-1 accent-accent" />
      <span>
        <b className="text-sm">{title}</b>
        {badge ? <span className="ml-1.5 text-xs font-semibold text-accent-strong">{badge}</span> : null}
        <br />
        <span className="text-[13px] text-muted">{desc}</span>
      </span>
    </label>
  );
  return (
    <Card>
      <div>
        <h1 className="mb-1 font-display text-xl font-bold">{t.privacyTitle}</h1>
        <p className="m-0 text-sm text-muted">{t.privacyIntro}</p>
      </div>
      <form action={savePrivacy} className="flex flex-col gap-3.5">
        <input type="hidden" name="lang" value={lang} />
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">{t.privacyTitle}</legend>
          {option("public", t.public, t.publicDesc, t.recommended)}
          {option("private", t.private, t.privateDesc)}
        </fieldset>
        <div className="flex items-center justify-between">
          <Link href={`/${lang}/welcome/link`} className="text-[13px] text-accent">{t.back}</Link>
          <button className={primaryButton}>{t.continue}</button>
        </div>
      </form>
    </Card>
  );
}

export default async function PrivacyStep({ params }: PageProps<"/[lang]/welcome/privacy">) {
  const dict = await getDictionary();
  return (
    <NarrowPage>
      <Progress step={3} label={dict.welcome.progress} />
      <Suspense fallback={<div className="h-[380px] rounded-xl border border-line bg-card" />}>
        <Step params={params} dict={dict} />
      </Suspense>
    </NarrowPage>
  );
}
