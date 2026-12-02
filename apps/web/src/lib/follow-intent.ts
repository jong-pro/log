/**
 * Follow intent (D-068): the player a signed-out visitor starred, remembered through sign-in/sign-up and the
 * first-login flow, then followed. Same shape and lifetime as the claim intent (D-066).
 */
export const FOLLOW_COOKIE = "ar_follow";
export const FOLLOW_MAX_AGE = 24 * 60 * 60;

export interface FollowIntent {
  platform: "tenhou";
  name: string;
}

export function parseFollowIntent(raw: string | undefined | null): FollowIntent | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { p?: unknown; n?: unknown };
    if (v.p === "tenhou" && typeof v.n === "string" && v.n.length > 0 && v.n.length <= 32) return { platform: "tenhou", name: v.n };
  } catch {
    // ignore a malformed cookie
  }
  return null;
}

export function encodeFollowIntent(i: FollowIntent): string {
  return JSON.stringify({ p: i.platform, n: i.name });
}

export const tenhouPlayerPath = (lang: string, name: string) => `/${lang}/tenhou/${encodeURIComponent(name)}`;
