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

void scan();
setInterval(() => void scan(), SCAN_MS);
