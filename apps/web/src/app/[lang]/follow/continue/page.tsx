import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAccount, homeFor } from "@/lib/account";
import { ApplyFollow } from "./apply-follow";

/**
 * Where sign-in returns to after a signed-out star (D-068). An unfinished first-login flow comes first (the
 * cookie waits; /welcome sends the user back here when it's done); then a server action follows the player
 * (only actions and routes may clear the cookie) and returns to their page.
 */
async function Continue({ params }: { params: PageProps<"/[lang]/follow/continue">["params"] }) {
  const { lang } = await params;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=/${lang}/follow/continue`);
  if (!account.profile?.handle || !account.profile?.onboarded_at) redirect(homeFor(lang, account));
  return <ApplyFollow lang={lang} />;
}

export default function FollowContinuePage({ params }: PageProps<"/[lang]/follow/continue">) {
  return (
    <main className="mx-auto max-w-[1200px] px-6 py-10">
      <Suspense fallback={null}>
        <Continue params={params} />
      </Suspense>
    </main>
  );
}
