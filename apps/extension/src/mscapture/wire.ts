/**
 * Mahjong Soul capture (debug build only): a generic protobuf wire decoder and the redaction rules. Pure, so it
 * can be tested. Frames: request [2, idxLo, idxHi, Wrapper], response [3, idxLo, idxHi, Wrapper], notification
 * [1, Wrapper]; Wrapper = { 1: name (string), 2: data (bytes) }. Approach after AsaChiri/majsoul-naga (MIT).
 */

export type Field = number | string | Uint8Array;
export type Msg = Map<number, Field[]>;

function varint(b: Uint8Array, p: number): [bigint, number] {
  let r = 0n;
  let s = 0n;
  for (;;) {
    if (p >= b.length) throw new Error("truncated varint");
    const c = b[p++]!;
    r |= BigInt(c & 0x7f) << s;
    s += 7n;
    if (c < 0x80) return [r, p];
    if (s > 70n) throw new Error("varint too long");
  }
}

/** Decodes one message level; throws if the bytes aren't a well-formed message. */
export function decode(b: Uint8Array): Msg {
  const out: Msg = new Map();
  let p = 0;
  while (p < b.length) {
    const [key, p1] = varint(b, p);
    p = p1;
    const field = Number(key >> 3n);
    const type = Number(key & 7n);
    if (field === 0) throw new Error("field 0");
    let v: Field;
    if (type === 0) {
      const [x, p2] = varint(b, p);
      p = p2;
      v = Number(x >= 1n << 63n ? x - (1n << 64n) : x);
    } else if (type === 2) {
      const [len, p2] = varint(b, p);
      const n = Number(len);
      if (p2 + n > b.length) throw new Error("truncated bytes");
      v = b.subarray(p2, p2 + n);
      p = p2 + n;
    } else if (type === 5) {
      if (p + 4 > b.length) throw new Error("truncated fixed32");
      v = new DataView(b.buffer, b.byteOffset + p, 4).getUint32(0, true);
      p += 4;
    } else if (type === 1) {
      if (p + 8 > b.length) throw new Error("truncated fixed64");
      v = Number(new DataView(b.buffer, b.byteOffset + p, 8).getBigUint64(0, true));
      p += 8;
    } else {
      throw new Error(`wire type ${type}`);
    }
    const list = out.get(field) ?? [];
    list.push(v);
    out.set(field, list);
  }
  return out;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });
const printable = (s: string) => !/[\u0000-\u0008\u000e-\u001f]/.test(s);
export const UUID = /^\d{6}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Json = number | string | Json[] | { [k: string]: Json };

export interface RedactRules {
  /** Keep this string as is (else it is masked). */
  keep: (s: string) => boolean;
}

/** Requests: only game uuids survive (requests carry tokens and credentials). */
export const strictRules: RedactRules = { keep: (s) => UUID.test(s) };
/** Server replies: short strings (nicknames, codes) and uuids survive; long strings and URLs are masked. */
export const replyRules: RedactRules = { keep: (s) => UUID.test(s) || (s.length <= 24 && !/^https?:/i.test(s)) };

function mask(s: string): string {
  const m = /^(https?:\/\/[^/]+)/i.exec(s);
  return m ? `${m[1]}/…[redacted ${s.length} chars]` : `[redacted ${s.length} chars]`;
}

/**
 * Turns bytes into readable JSON: nested messages are decoded when they parse cleanly, then printable UTF-8 is
 * a string (subject to the rules), else a short hex preview. Field numbers are the keys; repeated fields are
 * arrays.
 */
export function toJson(b: Uint8Array, rules: RedactRules, depth = 0): Json {
  try {
    const s = utf8.decode(b);
    if (printable(s) && s.length > 24) return rules.keep(s) ? s : mask(s);
  } catch {
    // binary: try it as a message
  }
  let m: Msg | null = null;
  if (depth < 12 && b.length > 0) {
    try {
      m = decode(b);
    } catch {
      m = null;
    }
  }
  if (m && m.size > 0) {
    const o: { [k: string]: Json } = {};
    for (const [f, vs] of m) {
      const js = vs.map((v) => (typeof v === "number" ? v : typeof v === "string" ? v : bytesJson(v, rules, depth + 1)));
      o[String(f)] = js.length === 1 ? js[0]! : js;
    }
    return o;
  }
  return bytesJson(b, rules, depth, true);
}

function bytesJson(b: Uint8Array, rules: RedactRules, depth: number, leaf = false): Json {
  try {
    const s = utf8.decode(b);
    // Long printable text is always a string (so masked unless kept): a token must never be "decoded" as a
    // message and leak in another shape.
    if (printable(s) && (leaf || s.length > 24 || !looksLikeMessage(b))) return rules.keep(s) ? s : mask(s);
  } catch {
    // not UTF-8
  }
  if (!leaf) return toJson(b, rules, depth);
  return `hex(${b.length}):${[...b.subarray(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join("")}${b.length > 16 ? "…" : ""}`;
}

function looksLikeMessage(b: Uint8Array): boolean {
  try {
    const m = decode(b);
    return m.size > 0 && [...m.keys()].every((k) => k < 64);
  } catch {
    return false;
  }
}

export interface Frame {
  kind: "notify" | "request" | "response";
  index: number | null;
  name: string; // method or message name ("" on responses: matched to the request by index)
  data: Uint8Array;
}

/** Splits a frame into its kind, index and Wrapper fields. */
export function parseFrame(buf: Uint8Array): Frame | null {
  const t = buf[0];
  if (t !== 1 && t !== 2 && t !== 3) return null;
  const body = t === 1 ? buf.subarray(1) : buf.subarray(3);
  let w: Msg;
  try {
    w = decode(body);
  } catch {
    return null;
  }
  const nameB = w.get(1)?.[0];
  const dataB = w.get(2)?.[0];
  let name = "";
  if (nameB instanceof Uint8Array) {
    try {
      name = utf8.decode(nameB);
    } catch {
      name = "";
    }
  }
  return {
    kind: t === 1 ? "notify" : t === 2 ? "request" : "response",
    index: t === 1 ? null : buf[1]! | (buf[2]! << 8),
    name,
    data: dataB instanceof Uint8Array ? dataB : new Uint8Array(),
  };
}

/** Sensitive methods: only their names are recorded, never a payload. */
export const SENSITIVE = /login|oauth|passport|password|email|phone|verif|bind|token|heartbeat|heatbeat|pay|bill|shop|recharge|mail|friend|chat|message/i;
/** Payloads we want in full (the whole point of the capture). */
export const RECORD = /fetchGameRecord|GameRecordList|GameRecordsDetail/;
/** Notifications / methods around a game's start and end, captured (redacted) more generously. */
export const GAME_EDGE = /authGame|enterGame|GameStart|GameEnd|EndGame|gameEnd|Result|RoomGame|matchGame|startUnifiedMatch|NotifyGame|syncGame|terminate/i;
