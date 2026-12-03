/**
 * Mahjong Soul capture — isolated-world relay, debug build only. Receives entries from the page hook and appends
 * them to chrome.storage.local (capped), where the popup can download them.
 */
import type { Entry } from "./main";

const KEY = "mscapture";
const MAX_ENTRIES = 6000;
let buffer: Entry[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const batch = buffer;
  buffer = [];
  const got = (await chrome.storage.local.get(KEY))[KEY] as Entry[] | undefined;
  const all = [...(got ?? []), ...batch];
  // Keep every payload-bearing entry; drop the oldest name-only entries first when over the cap.
  let list = all;
  if (list.length > MAX_ENTRIES) {
    const keep = list.filter((e) => e.payload !== undefined);
    const plain = list.filter((e) => e.payload === undefined).slice(-(Math.max(0, MAX_ENTRIES - keep.length)));
    list = [...keep, ...plain].sort((a, b) => a.at - b.at);
  }
  await chrome.storage.local.set({ [KEY]: list });
}

window.addEventListener("message", (ev: MessageEvent) => {
  if (ev.source !== window || !ev.data || ev.data.__anyriichiCapture !== true) return;
  buffer.push(ev.data.e as Entry);
  if (!timer) timer = setTimeout(() => void flush(), 1000);
});
