/** Turns the app's notices into the extension's toasts (same strings and look as the browser extension). */
import { isOver, isRankedPublic, resultOf, roomLabel, type Entry } from "../../extension/src/tenhou";
import { fill, lang, t } from "../../extension/src/i18n";
import type { Toast } from "../../extension/src/toast";
import { CONNECT_URL, type Notice, type ScanEntry } from "./protocol";

export function withVerdict(entries: Entry[], now: number): ScanEntry[] {
  return entries.map((e) => ({ ...e, eligible: isRankedPublic(e) && isOver(e, now) }));
}

const signed = (pt: number) => (pt > 0 ? `+${pt.toFixed(1)}` : pt.toFixed(1));

export function toToast(n: Notice, entries: readonly Entry[], base: string): Toast {
  const playerPage = (name: string) => `${base}/${lang}/tenhou/${encodeURIComponent(name)}`;
  switch (n.kind) {
    case "offline":
      return { title: t.offlineTitle, body: t.offlineBody, tone: "ok", href: CONNECT_URL };
    case "other":
      return { title: fill(t.otherTitle, { name: n.name }), body: t.otherBody, tone: "warn" };
    case "link":
      return { title: t.linkTitle, body: t.linkBody, tone: "error", href: `${base}/${lang}/settings#accounts` };
    case "one": {
      const e = entries.find((x) => x.log === n.log);
      const r = e ? resultOf(e, n.name) : null;
      const body = [roomLabel(n.log), r ? t.place[r.place - 1] : "", r ? signed(r.pt) : ""].filter(Boolean).join(" · ");
      return { title: t.submittedOne, body, tone: "ok", href: playerPage(n.name) };
    }
    case "many":
      return { title: fill(t.submittedMany, { n: n.n }), body: t.backlogBody, tone: "ok", href: playerPage(n.name) };
  }
}
