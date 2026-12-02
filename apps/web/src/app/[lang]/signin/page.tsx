import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getDictionary, type Dictionary } from "../dictionaries";
import { getAccount, homeFor } from "@/lib/account";
import { SignInForm } from "@/components/auth/sign-in-form";
import { NarrowPage } from "@/components/auth/ui";
import { ClaimStrip } from "@/components/claim-strip";
import { getClaimIntent } from "@/lib/claim-intent-server";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function SignIn({ params, searchParams, dict }: {
  params: PageProps<"/[lang]/signin">["params"];
  searchParams: PageProps<"/[lang]/signin">["searchParams"];
  dict: Dictionary;
}) {
  const { lang } = await params;
  const account = await getAccount();
  if (account) redirect(homeFor(lang, account));
  const sp = await searchParams;
  const mode = one(sp.mode);
  const intent = await getClaimIntent(null);
  return (
    <>
    {intent && <ClaimStrip text={dict.claim.strip.replace("{name}", intent.name)} notNow={dict.claim.notNow} />}
    <SignInForm
      lang={lang}
      next={one(sp.next)}
      initialMode={mode === "signup" || mode === "reset" ? mode : "signin"}
      initialError={one(sp.error) || null}
      t={dict.auth}
    />
    </>
  );
}

export default async function SignInPage({ params, searchParams }: PageProps<"/[lang]/signin">) {
  const dict = await getDictionary();
  return (
    <NarrowPage>
      <Suspense fallback={<div className="h-[560px] rounded-xl border border-line bg-card" />}>
        <SignIn params={params} searchParams={searchParams} dict={dict} />
      </Suspense>
      <p className="m-0 text-xs text-muted">{dict.auth.terms}</p>
    </NarrowPage>
  );
}
