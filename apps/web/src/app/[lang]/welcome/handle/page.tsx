import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { getAccount, homeFor } from "@/lib/account";
import { suggestHandle } from "@/lib/handle";
import { saveHandleOnboarding } from "@/lib/actions/handle";
import { Card, NarrowPage } from "@/components/auth/ui";
import { Progress } from "@/components/welcome/progress";
import { HandleField } from "@/components/handle-field";

/** First-login step 1 of 4 (D-062): choose your @handle. Also shown once to existing users without one. */
async function Step({ params, dict }: { params: PageProps<"/[lang]/welcome/handle">["params"]; dict: Dictionary }) {
  const { lang } = await params;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=/${lang}/welcome/handle`);
  // Already has a handle: this step no longer applies; changes happen in Settings → Profile.
  if (account.profile?.handle) redirect(`/${lang}/settings#profile`);
  const t = dict.handle;
  // Where to go once the handle is set: the rest of onboarding, or home for existing users.
  const next = homeFor(lang, { ...account, profile: account.profile ? { ...account.profile, handle: "set" } : null });
  return (
    <Card>
      <div>
        <h1 className="mb-1 font-display text-xl font-bold">{t.title}</h1>
        <p className="m-0 text-sm text-muted">{t.intro}</p>
      </div>
      <HandleField lang={lang} initial={suggestHandle(account.nameHint)} current={null}
        action={saveHandleOnboarding} submitLabel={dict.welcome.continue} t={t} nextHref={next} />
    </Card>
  );
}

export default async function HandleStep({ params }: PageProps<"/[lang]/welcome/handle">) {
  const dict = await getDictionary();
  return (
    <NarrowPage>
      <Progress step={1} label={dict.welcome.progress} />
      <Suspense fallback={<div className="h-[320px] rounded-xl border border-line bg-card" />}>
        <Step params={params} dict={dict} />
      </Suspense>
    </NarrowPage>
  );
}
