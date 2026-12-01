import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { getAccount, hasLinkedTenhou } from "@/lib/account";
import { Card, NarrowPage, Notice } from "@/components/auth/ui";
import { ConnectButton } from "@/components/extension/connect-button";

type Props = PageProps<"/[lang]/extension/connect">;

/** Opened by the extension popup with ?ext=<extension id> (docs/design/extension/browser-extension.md). */
async function Content({ params, searchParams, dict }: { params: Props["params"]; searchParams: Props["searchParams"]; dict: Dictionary }) {
  const [{ lang }, sp] = await Promise.all([params, searchParams]);
  const t = dict.extension;
  const ext = typeof sp.ext === "string" && /^[a-p]{32}$/.test(sp.ext) ? sp.ext : null;
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/extension/connect${ext ? `?ext=${ext}` : ""}`)}`);
  return (
    <Card>
      <h1 className="m-0 font-display text-xl font-bold">{t.connectTitle}</h1>
      {!ext ? (
        <Notice tone="warn">{t.badLink}</Notice>
      ) : !hasLinkedTenhou(account) ? (
        <Notice tone="warn">
          {dict.welcome.linkFirst} <Link href={`/${lang}/settings#accounts`} className="font-semibold">{dict.welcome.linkFirstCta}</Link>
        </Notice>
      ) : (
        <>
          <p className="m-0 text-sm text-muted">{t.connectIntro.replace("{name}", account.tenhou!.name)}</p>
          <ConnectButton extId={ext} name={account.tenhou!.name} lang={lang} t={t} />
        </>
      )}
    </Card>
  );
}

export default async function ExtensionConnectPage({ params, searchParams }: Props) {
  const dict = await getDictionary();
  return (
    <NarrowPage>
      <Suspense fallback={<div className="h-[240px] rounded-xl border border-line bg-card" />}>
        <Content params={params} searchParams={searchParams} dict={dict} />
      </Suspense>
    </NarrowPage>
  );
}
