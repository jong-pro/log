import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDictionary, type Dictionary } from "../../dictionaries";
import { getAccount, hasLinkedTenhou } from "@/lib/account";
import { Card, NarrowPage, Notice } from "@/components/auth/ui";
import { ConnectButton } from "@/components/extension/connect-button";

type Props = PageProps<"/[lang]/extension/connect">;

/**
 * Extension IDs allowed to receive a token (EXTENSION_IDS, comma-separated: the Chrome Web Store ID, plus
 * developers' unpacked IDs). Unset: any well-formed ID (development before the store listing).
 */
function allowed(id: string): boolean {
  const ids = (process.env.EXTENSION_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.length === 0 || ids.includes(id);
}

/**
 * Opened by the extension popup with ?ext=<extension id>, or by the Android app with ?app=android (its WebView
 * exposes a `JongProAndroid` bridge to this origin only). docs/design/extension/browser-extension.md.
 */
async function Content({ params, searchParams, dict }: { params: Props["params"]; searchParams: Props["searchParams"]; dict: Dictionary }) {
  const [{ lang }, sp] = await Promise.all([params, searchParams]);
  const t = dict.extension;
  const ext = typeof sp.ext === "string" && /^[a-p]{32}$/.test(sp.ext) && allowed(sp.ext) ? sp.ext : null;
  const android = sp.app === "android";
  const target = android ? { kind: "android" as const } : ext ? { kind: "extension" as const, id: ext } : null;
  const query = android ? "?app=android" : ext ? `?ext=${ext}` : "";
  const account = await getAccount();
  if (!account) redirect(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/extension/connect${query}`)}`);
  return (
    <Card>
      <h1 className="m-0 font-display text-xl font-bold">{t.connectTitle}</h1>
      {!target ? (
        <Notice tone="warn">{t.badLink}</Notice>
      ) : !hasLinkedTenhou(account) ? (
        <Notice tone="warn">
          {dict.welcome.linkFirst} <Link href={`/${lang}/settings#accounts`} className="font-semibold">{dict.welcome.linkFirstCta}</Link>
        </Notice>
      ) : (
        <>
          <p className="m-0 text-sm text-muted">{t.connectIntro.replace("{name}", account.tenhou!.name)}</p>
          <ConnectButton target={target} name={account.tenhou!.name} lang={lang} t={t} />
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
