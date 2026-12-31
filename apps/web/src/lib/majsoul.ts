/**
 * Mahjong Soul's lobby connection, just enough to fetch one game record (D-084; design: docs/design/majsoul-fetch.md
 * in jong-pro/kai). Frames: request [2, idxLo, idxHi, Wrapper], reply [3, idxLo, idxHi, Wrapper], Wrapper = {1: name,
 * 2: data}, all protobuf, keyed here by field number. Login order (requestConnection first) from InjusticeJudge issue
 * 37; field numbers from MahjongRepository/mahjong_soul_api; schema-free decoding after AsaChiri/majsoul-naga (MIT).
 */
export const GAME_ID = /^\d{6}-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** What the token extension copies. The version fields change with game updates, so they travel with the token. */
export interface MajsoulToken {
  endpoint: string;
  routeType: number;
  routeId: string;
  platform: string;
  type: number;
  token: string;
  uid: string;
  clientVersionString: string;
  resource: string;
  package: string;
  tag: string;
}

/** The copied token, checked field by field, or null. Only Mahjong Soul's own servers are accepted. */
export function parseToken(x: unknown): MajsoulToken | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const str = (k: string, max: number) => (typeof o[k] === "string" && (o[k] as string).length <= max ? (o[k] as string) : undefined);
  const int = (k: string) => (Number.isInteger(o[k]) && (o[k] as number) >= 0 && (o[k] as number) < 1000 ? (o[k] as number) : undefined);
  let host = "";
  try {
    const u = new URL(str("endpoint", 200) ?? "");
    if (u.protocol === "wss:" && !u.username && !u.password && (u.port === "" || u.port === "443")) host = u.hostname;
  } catch {
    return null;
  }
  if (host !== "mahjongsoul.com" && !host.endsWith(".mahjongsoul.com")) return null;
  const t = {
    endpoint: str("endpoint", 200),
    routeType: int("routeType"),
    routeId: str("routeId", 40),
    platform: str("platform", 40),
    type: int("type"),
    token: str("token", 1000),
    uid: str("uid", 40),
    clientVersionString: str("clientVersionString", 80),
    resource: str("resource", 40),
    package: str("package", 40),
    tag: str("tag", 20),
  };
  if (Object.values(t).some((v) => v === undefined) || !t.token || !t.uid || !t.clientVersionString || !t.routeId) return null;
  return t as MajsoulToken;
}

/** The token in MAJSOUL_TOKEN: the JSON the extension copies. Changing it needs a new deployment. */
export function envToken(text = process.env.MAJSOUL_TOKEN): MajsoulToken | null {
  try {
    return parseToken(JSON.parse(text ?? ""));
  } catch {
    return null;
  }
}

export type FailKind = "token" | "not_found" | "unreachable" | "no_log";
export class MajsoulError extends Error {
  constructor(
    readonly kind: FailKind,
    message: string,
  ) {
    super(message);
  }
}

type Value = number | boolean | string | Uint8Array;
type Msg = Record<number, number | Uint8Array>;
const utf8 = new TextDecoder();

function varint(n: number): number[] {
  const out: number[] = [];
  do {
    const b = n % 128;
    n = Math.floor(n / 128);
    out.push(n ? b | 128 : b);
  } while (n);
  return out;
}

export function encode(fields: Record<number, Value>): Uint8Array {
  const out: number[] = [];
  for (const [f, v] of Object.entries(fields)) {
    if (v === "" || v === 0 || v === false) continue; // proto3 leaves defaults out
    if (typeof v === "number" || v === true) out.push(...varint(Number(f) * 8), ...varint(Number(v)));
    else {
      const b = typeof v === "string" ? new TextEncoder().encode(v) : (v as Uint8Array);
      out.push(...varint(Number(f) * 8 + 2), ...varint(b.length), ...b);
    }
  }
  return Uint8Array.from(out);
}

/** One message level; a repeated field keeps its last value (none of the fields read here repeat). */
export function decode(b: Uint8Array): Msg {
  const out: Msg = {};
  let p = 0;
  const next = () => {
    let r = 0;
    let m = 1;
    for (;;) {
      if (p >= b.length) throw new Error("truncated message");
      const c = b[p++]!;
      r += (c & 127) * m;
      m *= 128;
      if (c < 128) return r;
    }
  };
  while (p < b.length) {
    const key = next();
    const f = Math.floor(key / 8);
    const type = key % 8;
    if (type === 0) out[f] = next();
    else if (type === 2) {
      const n = next();
      if (p + n > b.length) throw new Error("truncated message");
      out[f] = b.subarray(p, (p += n));
    } else if (type === 5) p += 4;
    else if (type === 1) p += 8;
    else throw new Error(`wire type ${type}`);
  }
  return out;
}

const REPLY_MS = 10_000;

/** Logs in, fetches one record, disconnects. Returns the raw ResGameRecord. */
export async function fetchRecord(t: MajsoulToken, game: string, Socket: typeof WebSocket = WebSocket): Promise<Uint8Array> {
  const ws = new Socket(t.endpoint);
  ws.binaryType = "arraybuffer";
  const waiting = new Map<number, (data: Uint8Array) => void>();
  let lost: (e: Error) => void = () => {};
  const closed = new Promise<never>((_, reject) => (lost = reject));
  closed.catch(() => {}); // a close with nothing waiting is fine
  ws.onmessage = (e: MessageEvent) => {
    try {
      const b = new Uint8Array(e.data as ArrayBuffer);
      if (b[0] !== 3) return; // notifications
      const data = decode(b.subarray(3))[2];
      waiting.get(b[1]! | (b[2]! << 8))?.(data instanceof Uint8Array ? data : new Uint8Array());
    } catch (err) {
      lost(new MajsoulError("unreachable", (err as Error).message));
    }
  };
  ws.onclose = () => lost(new MajsoulError("unreachable", "connection closed"));

  const within = async <T>(what: string, p: Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new MajsoulError("unreachable", `${what}: no reply`)), REPLY_MS);
    });
    try {
      return await Promise.race([p, closed, late]);
    } finally {
      clearTimeout(timer);
    }
  };
  let index = 0;
  /** `refused`: what an error code in the reply to this call means. */
  const call = async (name: string, body: Record<number, Value>, refused: FailKind) => {
    const i = ++index;
    const reply = new Promise<Uint8Array>((resolve) => waiting.set(i, resolve));
    ws.send(Uint8Array.from([2, i & 255, i >> 8, ...encode({ 1: name, 2: encode(body) })]));
    const raw = await within(name, reply);
    const m = decode(raw);
    const code = m[1] instanceof Uint8Array ? decode(m[1])[1] : 0;
    if (code) throw new MajsoulError(refused, `${name}: error ${code}`);
    return { m, raw };
  };

  try {
    await within("connect", new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new MajsoulError("unreachable", "couldn't connect"));
    }));
    await call(".lq.Route.requestConnection", { 2: t.routeType, 3: t.routeId, 4: Math.floor(Date.now() / 1000), 6: t.platform }, "unreachable");
    const auth = await call(".lq.Lobby.oauth2Auth", { 1: t.type, 2: t.token, 3: t.uid, 4: t.clientVersionString }, "token");
    const access = auth.m[2] instanceof Uint8Array ? utf8.decode(auth.m[2]) : "";
    const check = await call(".lq.Lobby.oauth2Check", { 1: t.type, 2: access }, "token");
    if (!check.m[2]) throw new MajsoulError("token", "no game account behind this token");
    await call(
      ".lq.Lobby.oauth2Login",
      {
        1: t.type,
        2: access,
        4: encode({ 1: "pc", 2: "pc", 5: true, 7: "web" }),
        5: crypto.randomUUID(),
        6: encode({ 1: t.resource, 2: t.package }),
        10: t.clientVersionString,
        11: t.tag,
      },
      "token",
    );
    const { m, raw } = await call(".lq.Lobby.fetchGameRecord", { 1: game, 2: t.clientVersionString }, "not_found");
    // Field 5 would be a separate download address; no record seen so far uses it.
    if (!(m[4] instanceof Uint8Array)) throw new MajsoulError("no_log", "the record came without its log");
    return raw;
  } finally {
    ws.onclose = null;
    ws.close();
  }
}
