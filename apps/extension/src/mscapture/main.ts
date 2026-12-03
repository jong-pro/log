/**
 * Mahjong Soul capture — page (MAIN world) part, debug build only. Wraps window.WebSocket before the game loads
 * and reports frame summaries to the relay with window.postMessage. Payloads are kept only for game records and
 * game start/end messages, redacted (wire.ts); sensitive methods are recorded by name only.
 */
import { GAME_EDGE, parseFrame, RECORD, replyRules, SENSITIVE, strictRules, toJson, type Json } from "./wire";

export interface Entry {
  at: number;
  host: string;
  dir: "in" | "out";
  kind: string;
  name: string;
  size: number;
  payload?: Json;
  rawB64?: string; // fetchGameRecord-family responses only
}

const post = (e: Entry) => window.postMessage({ __anyriichiCapture: true, e }, location.origin);
const seen = new Map<string, number>(); // payloads kept per notification name
const NOTIFY_SAMPLES = 2;
const EDGE_SAMPLES = 30;

function b64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function bytesOf(d: unknown): Uint8Array | null {
  if (d instanceof ArrayBuffer) return new Uint8Array(d);
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  return null;
}

function record(host: string, dir: "in" | "out", buf: Uint8Array, pending: Map<number, string>) {
  const f = parseFrame(buf);
  if (!f) return;
  let name = f.name;
  if (f.kind === "request" && f.index !== null) pending.set(f.index, name);
  if (f.kind === "response" && f.index !== null) {
    name = pending.get(f.index) ?? "(unmatched response)";
    pending.delete(f.index);
  }
  const e: Entry = { at: Date.now(), host, dir, kind: f.kind, name, size: buf.length };
  if (!SENSITIVE.test(name)) {
    try {
      if (f.kind === "request") {
        if (RECORD.test(name) || GAME_EDGE.test(name)) e.payload = toJson(f.data, strictRules);
      } else if (f.kind === "response") {
        if (RECORD.test(name)) {
          e.payload = toJson(f.data, replyRules);
          if (f.data.length <= 4 << 20) e.rawB64 = b64(f.data);
        } else if (GAME_EDGE.test(name)) {
          e.payload = toJson(f.data, replyRules);
        }
      } else {
        const n = (seen.get(name) ?? 0) + 1;
        seen.set(name, n);
        if (n <= (GAME_EDGE.test(name) ? EDGE_SAMPLES : NOTIFY_SAMPLES)) e.payload = toJson(f.data, replyRules);
      }
    } catch (err) {
      e.payload = `decode error: ${(err as Error).message}`;
    }
  }
  post(e);
}

const Orig = window.WebSocket;
window.WebSocket = new Proxy(Orig, {
  construct(target, args: [string | URL, (string | string[])?]) {
    const ws = new target(...args);
    let host = "?";
    try {
      host = new URL(String(args[0])).host;
    } catch {
      // keep "?"
    }
    const pending = new Map<number, string>();
    post({ at: Date.now(), host, dir: "out", kind: "open", name: "(socket opened)", size: 0 });
    const send = ws.send.bind(ws);
    ws.send = (data: string | ArrayBufferLike | Blob | ArrayBufferView) => {
      try {
        const b = bytesOf(data);
        if (b) record(host, "out", b, pending);
      } catch {
        // never break the game
      }
      return send(data);
    };
    ws.addEventListener("message", (ev: MessageEvent) => {
      try {
        const b = bytesOf(ev.data);
        if (b) record(host, "in", b, pending);
        else if (ev.data instanceof Blob) void ev.data.arrayBuffer().then((ab) => record(host, "in", new Uint8Array(ab), pending));
      } catch {
        // never break the game
      }
    });
    return ws;
  },
});
