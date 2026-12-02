import "server-only";
import { cookies } from "next/headers";
import { CLAIM_COOKIE, parseClaimIntent, type ClaimIntent } from "./claim-intent";
import { homeFor, type Account } from "./account";

/** The pending claim intent, unless the user already claims that player. Reads cookies: call inside <Suspense>. */
export async function getClaimIntent(account: Account | null): Promise<ClaimIntent | null> {
  const intent = parseClaimIntent((await cookies()).get(CLAIM_COOKIE)?.value);
  if (!intent) return null;
  if (account?.tenhouAll.some((c) => c.name === intent.name)) return null;
  return intent;
}

export async function clearClaimIntent(): Promise<void> {
  (await cookies()).delete(CLAIM_COOKIE);
}

/** Signed-in destination for a claim: the onboarding flow if unfinished, else Settings → Add another. */
export function claimDestination(lang: string, account: Account): string {
  if (!account.profile?.handle || !account.profile?.onboarded_at) return homeFor(lang, account);
  return `/${lang}/settings?claim=1#accounts`;
}
