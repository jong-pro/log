/** Mahjong Soul capture — popup, debug build only: counts, download as JSON, clear. */
import type { Entry } from "./main";

const KEY = "mscapture";
const $ = (id: string) => document.getElementById(id)!;

async function load(): Promise<Entry[]> {
  return ((await chrome.storage.local.get(KEY))[KEY] as Entry[] | undefined) ?? [];
}

async function render() {
  const list = await load();
  const withPayload = list.filter((e) => e.payload !== undefined).length;
  const records = list.filter((e) => e.rawB64).length;
  $("summary").textContent = `${list.length} messages · ${withPayload} with payload · ${records} replay records`;
  const counts = new Map<string, number>();
  for (const e of list) counts.set(`${e.kind} ${e.name}`, (counts.get(`${e.kind} ${e.name}`) ?? 0) + 1);
  $("names").textContent = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${n}× ${k}`).join("\n");
}

$("download").addEventListener("click", async () => {
  const list = await load();
  const blob = new Blob([JSON.stringify({ capturedAt: new Date().toISOString(), userAgent: navigator.userAgent, entries: list }, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mahjongsoul-capture-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
  a.click();
});
$("clear").addEventListener("click", async () => {
  await chrome.storage.local.remove(KEY);
  void render();
});
void render();
setInterval(() => void render(), 2000);
