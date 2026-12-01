import { fill, t } from "./i18n";
import type { Status } from "./protocol";

const $ = (id: string) => document.getElementById(id)!;

async function render(): Promise<void> {
  const s = (await chrome.runtime.sendMessage({ type: "status" })) as Status | null;
  if (!s) return;
  const on = s.connected && !!s.name;
  $("pill").textContent = on ? t.connected : t.notConnected;
  $("pill").classList.toggle("on", on);
  $("on").hidden = !on;
  $("off").hidden = on;
  if (on) {
    $("for").textContent = fill(t.submittingFor, { name: s.name! });
    $("lSubmitted").textContent = t.submitted;
    $("submitted").textContent = String(s.submitted);
    $("lLast").textContent = t.last;
    $("last").textContent = s.lastSubmitted
      ? new Date(s.lastSubmitted).toLocaleString(s.lang, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
      : t.none;
    $("reads").textContent = t.readsOnly + (s.skipped ? " " + fill(t.skipped, { n: s.skipped, name: s.name! }) : "");
    const page = $("myPage") as HTMLAnchorElement;
    page.textContent = t.myPage;
    page.href = `${s.base}/${s.lang}/tenhou/${encodeURIComponent(s.name!)}`;
    $("disconnect").textContent = t.disconnect;
  } else {
    $("intro").textContent = t.connectIntro;
    $("connect").textContent = t.connect;
    $("note").textContent = t.connectNote;
    $("connect").onclick = () => {
      void chrome.tabs.create({ url: `${s.base}/${s.lang}/extension/connect?ext=${chrome.runtime.id}` });
      window.close();
    };
  }
}

$("disconnect").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "disconnect" });
  await render();
});

void render();
