import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getAccount, homeFor } from "@/lib/account";
import { FOLLOW_COOKIE, parseFollowIntent } from "@/lib/follow-intent";

/** Routes a signed-in user: unfinished first-login flow → step 1; a pending follow; otherwise their page. */
async function Route({ params }: { params: PageProps<"/[lang]/welcome">["params"] }) {
  const { lang } = await params;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin`);
  const onboarded = !!account.profile?.handle && !!account.profile?.onboarded_at;
  // A player starred while signed out (D-068) is followed once the first-login flow is done.
  if (onboarded && parseFollowIntent((await cookies()).get(FOLLOW_COOKIE)?.value)) redirect(`/${lang}/follow/continue`);
  redirect(homeFor(lang, account));
  return null;
}

export default function WelcomePage({ params }: PageProps<"/[lang]/welcome">) {
  return (
    <Suspense fallback={null}>
      <Route params={params} />
    </Suspense>
  );
}
