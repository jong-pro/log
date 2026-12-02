/**
 * Background service worker: holds the scoped anyRiichi token, decides which games are new, submits them and
 * tells the content script which toasts to show (docs/design/extension/browser-extension.md).
 */
import { classify, myName, resultOf, roomLabel, type Entry } from "./tenhou";
import { fill, lang, t } from "./i18n";
import type { Toast } from "./toast";
import type { ConnectMessage, Message, ScanReply, Status } from "./protocol";

declare const __BASE__: string; // anyRiichi origin, set at build time
const BASE = __BASE__;
const HANDLED_CAP = 1000;

interface State {
  token?: string;
  name?: string; // main linked Tenhou name
  names?: string[]; // every linked Tenhou name, main first (D-066)
  namesAt?: number; // when names were last fetched
  handled?: string[]; // log ids already submitted or deliberately skipped
  offlineNotified?: string[]; // log ids we've told the user about while not connected
  backlog?: boolean; // next submission is the first after connecting
  submitted?: number;
  lastSubmitted?: string;
  skipped?: number;
}

const load = () => chrome.storage.local.get(null) as Promise<State>;
const save = (s: Partial<State>) => chrome.storage.local.set(s as Record<string, unknown>);
const capped = (ids: string[]) => ids.slice(-HANDLED_CAP);
const playerPage = (name: string) => `${BASE}/${lang}/tenhou/${encodeURIComponent(name)}`;
const connectPage = () => `${BASE}/${lang}/extension/connect?ext=${chrome.runtime.id}`;

async function api(path: string, token: string, body?: unknown): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function signed(pt: number): string {
  return pt > 0 ? `+${pt.toFixed(1)}` : pt.toFixed(1);
}

function gameBody(e: Entry, name: string): string {
  const r = resultOf(e, name);
  return [roomLabel(e.log), r ? t.place[r.place - 1] : "", r ? signed(r.pt) : ""].filter(Boolean).join(" · ");
}

// Scans from several tabs are handled one at a time so a game is never submitted twice.
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => undefined);
  return next;
}

async function handleScan(entries: Entry[]): Promise<ScanReply> {
  const s = await load();
  const handled = new Set(s.handled ?? []);

  if (!s.token || !s.name) {
    // Not connected: mention each new ranked game once, so the user knows it wasn't submitted.
    const notified = new Set(s.offlineNotified ?? []);
    const fresh = classify(entries, new Set([...handled, ...notified]), "").others;
    if (fresh.length === 0) return { toasts: [] };
    await save({ offlineNotified: capped([...notified, ...fresh.map((e) => e.log)]) });
    return { toasts: [{ title: t.offlineTitle, body: t.offlineBody, tone: "ok", href: connectPage() }] };
  }

  let names = s.names?.length ? s.names : [s.name];
  let { mine, others } = classify(entries, handled, names);
  // A game by a name we don't know may be a newly linked alt: refresh the names (at most once a minute).
  if (others.length && Date.now() - (s.namesAt ?? 0) > 60_000) {
    const me = await fetchMe(s.token);
    if (me && me !== "revoked" && me.names.length) {
      names = me.names;
      ({ mine, others } = classify(entries, handled, names));
    }
  }
  const toasts: Toast[] = [];
  if (others.length) {
    for (const e of others) handled.add(e.log);
    await save({ handled: capped([...handled]), skipped: (s.skipped ?? 0) + others.length });
    if (!s.backlog) toasts.push({ title: fill(t.otherTitle, { name: s.name }), body: t.otherBody, tone: "warn" });
  }
  if (mine.length === 0) return { toasts };

  let res: Response;
  try {
    res = await api("/api/ext/tenhou-logs", s.token, { ids: mine.map((e) => e.log) });
  } catch {
    return { toasts }; // offline: retry on the next scan
  }
  if (res.status === 401) {
    await chrome.storage.local.remove(["token", "name", "names"]);
    return { toasts: [...toasts, { title: t.offlineTitle, body: t.offlineBody, tone: "ok", href: connectPage() }] };
  }
  if (res.status === 409) {
    return { toasts: [...toasts, { title: t.linkTitle, body: t.linkBody, tone: "error", href: `${BASE}/${lang}/settings#accounts` }] };
  }
  if (!res.ok) return { toasts };

  const { results } = (await res.json()) as { results: { log_id: string; status: string }[] };
  const accepted = results.filter((r) => r.status === "queued" || r.status === "duplicate").map((r) => r.log_id);
  for (const r of results) handled.add(r.log_id);
  await save({
    handled: capped([...handled]),
    backlog: false,
    submitted: (s.submitted ?? 0) + accepted.length,
    lastSubmitted: accepted.length ? new Date().toISOString() : s.lastSubmitted,
  });
  if (accepted.length === 1) {
    const e = mine.find((x) => x.log === accepted[0])!;
    const who = myName(e, names) ?? s.name;
    toasts.push({ title: t.submittedOne, body: gameBody(e, who), tone: "ok", href: playerPage(who) });
  } else if (accepted.length > 1) {
    toasts.push({ title: fill(t.submittedMany, { n: accepted.length }), body: t.backlogBody, tone: "ok", href: playerPage(s.name) });
  }
  return { toasts };
}

interface Me { name: string | null; names: string[]; submitted: number; lastSubmitted: string | null }

/** Fetches and stores the account (linked names, counts); null when offline, "revoked" clears the token. */
async function fetchMe(token: string): Promise<Me | null | "revoked"> {
  try {
    const res = await api("/api/ext/me", token);
    if (res.status === 401) {
      await chrome.storage.local.remove(["token", "name", "names"]);
      return "revoked";
    }
    if (!res.ok) return null;
    const raw = (await res.json()) as { name: string | null; names?: string[]; submitted: number; lastSubmitted: string | null };
    const me: Me = { ...raw, names: raw.names ?? (raw.name ? [raw.name] : []) };
    await save({ name: me.name ?? undefined, names: me.names, namesAt: Date.now(), submitted: me.submitted, lastSubmitted: me.lastSubmitted ?? undefined });
    return me;
  } catch {
    return null; // offline
  }
}

async function status(): Promise<Status> {
  const s = await load();
  let { name, submitted, lastSubmitted } = s;
  if (s.token) {
    const me = await fetchMe(s.token);
    if (me === "revoked") return status();
    if (me) ({ name, submitted, lastSubmitted } = { name: me.name ?? undefined, submitted: me.submitted, lastSubmitted: me.lastSubmitted ?? undefined });
  }
  return {
    connected: !!s.token, name: name ?? null, submitted: submitted ?? 0, lastSubmitted: lastSubmitted ?? null,
    skipped: s.skipped ?? 0, base: BASE, lang,
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const m = msg as Message;
  if (m.type === "scan") serial(() => handleScan(m.entries)).then(reply, () => reply({ toasts: [] }));
  else if (m.type === "status") status().then(reply, () => reply(null));
  else if (m.type === "disconnect") {
    serial(async () => {
      const s = await load();
      if (s.token) await api("/api/ext/disconnect", s.token, {}).catch(() => undefined);
      await chrome.storage.local.remove(["token", "name", "names", "backlog"]);
    }).then(() => reply({ ok: true }), () => reply({ ok: false }));
  } else return false;
  return true; // async reply
});

// The anyRiichi connect page hands over a token (externally_connectable restricts senders to BASE).
chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  const m = msg as ConnectMessage;
  const from = sender.origin ?? (sender.url ? new URL(sender.url).origin : "");
  if (from !== BASE || m?.type !== "anyriichi:connect" || !/^ar_[0-9a-f]{64}$/.test(m.token) || !m.name) {
    reply({ ok: false });
    return false;
  }
  serial(() => save({ token: m.token, name: m.name, backlog: true, skipped: 0 })).then(() => reply({ ok: true }), () => reply({ ok: false }));
  return true;
});

// Content scripts in tabs that were already open don't survive an install, update or reload: inject a fresh
// copy so the next finished game is picked up without reloading Tenhou.
chrome.runtime.onInstalled.addListener(() => {
  void chrome.tabs.query({ url: ["https://tenhou.net/3/*", "https://tenhou.net/4/*"] }).then((tabs) => {
    for (const tab of tabs) {
      if (tab.id !== undefined) {
        chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }).catch(() => undefined);
      }
    }
  });
});
