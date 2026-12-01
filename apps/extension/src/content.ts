/**
 * tenhou.net content script: reads the client's local game list (read-only), hands it to the background
 * worker, and shows the toasts it returns. Touches nothing else on the page.
 *
 * Polling: every 15 s, or every 3 s while a game that started during this page's life is still being played
 * (Tenhou writes the slot at game start and fills the scores at the end), so the result toast appears
 * within seconds of the game ending.
 */
import { isFinished, pollDelay, readSlots, SLOW_MS, type Entry } from "./tenhou";
import { showToast, type Toast } from "./toast";
import type { ScanReply } from "./protocol";

let ignore: Set<string> | null = null; // slots already unfinished on the first scan
const firstSeen = new Map<string, number>(); // unfinished slot → first seen
let lastSent = "";

function read(): Entry[] | null {
  try {
    return readSlots((k) => window.localStorage.getItem(k));
  } catch {
    return null; // storage unavailable
  }
}

/** Scans once; returns the delay before the next scan. */
async function scan(): Promise<number> {
  const entries = read();
  if (!entries) return SLOW_MS;
  const now = Date.now();
  if (ignore === null) ignore = new Set(entries.filter((e) => !isFinished(e)).map((e) => e.log));
  for (const e of entries) if (!isFinished(e) && !firstSeen.has(e.log)) firstSeen.set(e.log, now);
  const delay = pollDelay(entries, ignore, firstSeen, now);

  // Only bother the background worker when the list changed (or after a failed hand-off).
  const signature = entries.map((e) => `${e.log}:${e.sc.length}`).join("|");
  if (entries.length === 0 || signature === lastSent) return delay;
  try {
    const reply = (await chrome.runtime.sendMessage({ type: "scan", entries })) as ScanReply | undefined;
    lastSent = signature;
    for (const toast of reply?.toasts ?? []) showToast(toast as Toast);
  } catch {
    // extension reloaded or worker asleep: try again next tick
  }
  return delay;
}

// After the extension is reloaded or updated, this copy loses its connection ("orphaned") and the background
// injects a fresh one into open tabs. Copies share one global (same extension id), so each registers a liveness
// check: a new copy starts only if no connected copy is already running, and orphaned copies stop themselves.
const g = globalThis as { __anyriichiAlive?: () => boolean };
const alive = () => {
  try {
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
};
if (!g.__anyriichiAlive?.()) {
  g.__anyriichiAlive = alive;
  const loop = async () => {
    if (!alive()) return;
    setTimeout(loop, await scan());
  };
  void loop();
}
