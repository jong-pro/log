/**
 * Claim intent (D-066): the player someone clicked "Claim" on, remembered through sign-up so the link step
 * opens on that player. A small first-party cookie (platform + name, 24 h, SameSite=Lax) so it survives the
 * OAuth round trip and an email-confirmation link opened in the same browser. Not secret (a public player
 * name) and readable by the page so "Not now" / "Not you?" can clear it client-side.
 */
export const CLAIM_COOKIE = "ar_claim";
export const CLAIM_MAX_AGE = 24 * 60 * 60;

export interface ClaimIntent {
  platform: "tenhou";
  name: string;
}

export function parseClaimIntent(raw: string | undefined | null): ClaimIntent | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { p?: unknown; n?: unknown }; // Next decodes the cookie value
    if (v.p === "tenhou" && typeof v.n === "string" && v.n.length > 0 && v.n.length <= 32) return { platform: "tenhou", name: v.n };
  } catch {
    // ignore a malformed cookie
  }
  return null;
}

/** Cookie value (plain JSON: NextResponse.cookies.set encodes it). */
export function encodeClaimIntent(i: ClaimIntent): string {
  return JSON.stringify({ p: i.platform, n: i.name });
}

/** Client-side: forget the intent ("Not now", "Not you?"). */
export function clearClaimIntentCookie(): void {
  document.cookie = `${CLAIM_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}
