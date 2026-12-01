/**
 * tenhou.net content script: reads the client's local game list (read-only) at load and every 15 s,
 * hands it to the background worker, and shows the toasts it returns. Touches nothing else on the page.
 */
import { readSlots } from "./tenhou";
import { showToast, type Toast } from "./toast";
import type { ScanReply } from "./protocol";

const SCAN_MS = 15_000;

async function scan(): Promise<void> {
  let entries;
  try {
    entries = readSlots((k) => window.localStorage.getItem(k));
  } catch {
    return; // storage unavailable
  }
  if (entries.length === 0) return;
  try {
    const reply = (await chrome.runtime.sendMessage({ type: "scan", entries })) as ScanReply | undefined;
    for (const toast of reply?.toasts ?? []) showToast(toast as Toast);
  } catch {
    // extension reloaded or worker asleep: try again next tick
  }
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
  void scan();
  const timer = setInterval(() => (alive() ? void scan() : clearInterval(timer)), SCAN_MS);
}
