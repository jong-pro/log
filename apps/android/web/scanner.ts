/**
 * tenhou.net page script for the jong.pro Android app: the browser extension's content script
 * (apps/extension/src/content.ts) with the app bridge in place of chrome.runtime. Injected at document start into
 * https://tenhou.net frames; reads localStorage log0…log39 (read-only) and posts them to the app, which decides
 * what to submit and replies with notices to show.
 */
import { isFinished, pollDelay, readSlots, SLOW_MS, type Entry } from "../../extension/src/tenhou";
import { showToast } from "../../extension/src/toast";
import { toToast, withVerdict } from "./notices";
import type { ScanMessage, ScanReply } from "./protocol";

declare const __BASE__: string;

interface Bridge {
  postMessage(message: string): void;
  onmessage: ((event: { data: string }) => void) | null;
}

// Tenhou's client adds a "上にゆっくりスクロールしてください" strip under the game on touch browsers, so the address bar
// can be scrolled away, unless it runs as an installed app (window.cordova, navigator.standalone or display-mode
// standalone; 1912.js uses that flag for nothing else). We're full screen with no address bar, so say standalone,
// as the official app's Cordova shell does. Must run before Tenhou's script loads (document start).
if (window.top === window && !("standalone" in navigator && (navigator as { standalone?: boolean }).standalone)) {
  try {
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
  } catch {
    // non-configurable on this WebView: the strip stays
  }
}

const bridge = (globalThis as { JongProScan?: Bridge }).JongProScan;
const g = globalThis as { __jongproScanner?: true };

if (bridge && window.top === window && /^\/[34]\//.test(location.pathname) && !g.__jongproScanner) {
  g.__jongproScanner = true;

  let ignore: Set<string> | null = null; // slots already unfinished on the first scan
  const firstSeen = new Map<string, number>();
  let lastSent = "";
  let sentEntries: Entry[] = [];
  let pending: string | null = null; // signature awaiting a reply

  bridge.onmessage = (event) => {
    if (pending !== null) lastSent = pending;
    pending = null;
    try {
      const reply = JSON.parse(event.data) as ScanReply;
      for (const n of reply.notices ?? []) showToast(toToast(n, sentEntries, __BASE__));
    } catch {
      // malformed reply: ignore
    }
  };

  const read = (): Entry[] | null => {
    try {
      return readSlots((k) => window.localStorage.getItem(k));
    } catch {
      return null;
    }
  };

  const scan = (): number => {
    const entries = read();
    if (!entries) return SLOW_MS;
    const now = Date.now();
    if (ignore === null) ignore = new Set(entries.filter((e) => !isFinished(e)).map((e) => e.log));
    for (const e of entries) if (!isFinished(e) && !firstSeen.has(e.log)) firstSeen.set(e.log, now);
    const delay = pollDelay(entries, ignore, firstSeen, now);
    // Eligibility depends on the clock (games become "over" 3 h after their start hour), so it's in the signature.
    const verdict = withVerdict(entries, now);
    const signature = verdict.map((e) => `${e.log}:${e.sc.length}:${+e.eligible}`).join("|");
    if (entries.length === 0 || signature === lastSent || pending !== null) return delay;
    pending = signature;
    sentEntries = entries;
    const msg: ScanMessage = { type: "scan", entries: verdict };
    bridge.postMessage(JSON.stringify(msg));
    return delay;
  };

  // The app calls this after connecting or disconnecting, so the stored games are reconsidered right away.
  (globalThis as { __jongproRescan?: () => void }).__jongproRescan = () => {
    lastSent = "";
    scan();
  };

  const loop = () => setTimeout(loop, scan());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", loop, { once: true });
  else loop();
}
