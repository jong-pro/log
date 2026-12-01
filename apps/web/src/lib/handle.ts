/** anyRiichi handles (D-062): 3–15 of [A-Za-z0-9_], unique case-insensitively; the database is authoritative. */
export const HANDLE_RE = /^[A-Za-z0-9_]{3,15}$/;
export const HANDLE_CHANGE_DAYS = 30;

/** A slug-safe starting suggestion from a provider name or email local part. */
export function suggestHandle(hint: string | null): string {
  const base = (hint ?? "").normalize("NFKD").replace(/[^A-Za-z0-9_]/g, "").slice(0, 15);
  return base.length >= 3 ? base : "";
}

export const handlePath = (lang: string, handle: string) => `/${lang}/@${handle}`;
