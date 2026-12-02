import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAccount } from "@/lib/account";
import { claimDestination } from "@/lib/claim-intent-server";

/**
 * Where sign-in returns to after "Claim {name}" (D-066). A page, not the claim route: the sign-in form navigates
 * client-side, and only a page's redirect() updates the address bar. The intent cookie is already set.
 */
async function Continue({ params }: { params: PageProps<"/[lang]/claim/continue">["params"] }) {
  const { lang } = await params;
  const account = await getAccount();
  redirect(account ? claimDestination(lang, account) : `/${lang}/signin?mode=signup&next=/${lang}/claim/continue`);
  return null;
}

export default function ClaimContinuePage({ params }: PageProps<"/[lang]/claim/continue">) {
  return (
    <Suspense fallback={null}>
      <Continue params={params} />
    </Suspense>
  );
}
