import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAccount, homeFor } from "@/lib/account";

/** Routes a signed-in user: unfinished first-login flow → step 1; otherwise their page. */
async function Route({ params }: { params: PageProps<"/[lang]/welcome">["params"] }) {
  const { lang } = await params;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin`);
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
