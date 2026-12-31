import { describe, expect, it } from "vitest";
import { decode, encode, envToken, fetchRecord, MajsoulError, parseToken, type MajsoulToken } from "./majsoul";
import { kaiCors, keyOf } from "./majsoul-access";

const token: MajsoulToken = {
  endpoint: "wss://engs.mahjongsoul.com/gateway", routeType: 1, routeId: "en-2", platform: "Web", type: 22, token: "secret", uid: "123",
  clientVersionString: "WebGL_2022-0.16.310", resource: "0.16.310", package: "4.0.13", tag: "en",
};
const GAME = "261230-00000000-0000-0000-0000-000000000000";
const text = (v: unknown) => new TextDecoder().decode(v as Uint8Array);

/** A server answering each method with a reply body; undefined closes the connection. */
function server(replies: Record<string, Uint8Array | undefined>) {
  const calls: { name: string; body: ReturnType<typeof decode> }[] = [];
  let open = 0;
  class Fake {
    onopen?: () => void;
    onmessage?: (e: { data: ArrayBuffer }) => void;
    onclose: (() => void) | null = null;
    constructor() {
      open++;
      setTimeout(() => this.onopen?.());
    }
    send(d: Uint8Array) {
      const w = decode(d.subarray(3));
      const name = text(w[1]).split(".").pop()!;
      calls.push({ name, body: decode(w[2] as Uint8Array) });
      const body = replies[name];
      setTimeout(() => {
        if (!body) return this.onclose?.();
        this.onmessage?.({ data: Uint8Array.from([1, ...encode({ 1: ".lq.NotifyX" })]).buffer }); // ignored
        this.onmessage?.({ data: Uint8Array.from([3, d[1]!, d[2]!, ...encode({ 2: body })]).buffer });
      });
    }
    close() {
      open--;
    }
  }
  return { calls, Socket: Fake as unknown as typeof WebSocket, open: () => open };
}
const good = {
  requestConnection: encode({ 3: 1 }), oauth2Auth: encode({ 2: "access" }), oauth2Check: encode({ 2: true }),
  oauth2Login: encode({ 2: 5 }), fetchGameRecord: encode({ 3: encode({ 1: GAME }), 4: "log" }),
};
const error = (code: number) => encode({ 1: encode({ 1: code }) });
const kindOf = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof MajsoulError ? e.kind : String(e)));

describe("fetchRecord", () => {
  it("logs in in order, asks for one game, and disconnects", async () => {
    const s = server(good);
    expect(await fetchRecord(token, GAME, s.Socket)).toEqual(good.fetchGameRecord);
    expect(s.calls.map((c) => c.name)).toEqual(["requestConnection", "oauth2Auth", "oauth2Check", "oauth2Login", "fetchGameRecord"]);
    expect(text(s.calls[1]!.body[2])).toBe("secret");
    expect(text(s.calls[3]!.body[2])).toBe("access");
    expect(text(s.calls[4]!.body[1])).toBe(GAME);
    expect(s.open()).toBe(0);
  });
  it("tells a refused token from a missing game and a lost connection", async () => {
    expect(await kindOf(fetchRecord(token, GAME, server({ ...good, oauth2Auth: error(110) }).Socket))).toBe("token");
    expect(await kindOf(fetchRecord(token, GAME, server({ ...good, oauth2Check: encode({}) }).Socket))).toBe("token");
    expect(await kindOf(fetchRecord(token, GAME, server({ ...good, oauth2Login: error(151) }).Socket))).toBe("token");
    expect(await kindOf(fetchRecord(token, GAME, server({ ...good, fetchGameRecord: error(1203) }).Socket))).toBe("not_found");
    expect(await kindOf(fetchRecord(token, GAME, server({ ...good, fetchGameRecord: encode({ 5: "https://x" }) }).Socket))).toBe("no_log");
    const s = server({ ...good, oauth2Login: undefined });
    expect(await kindOf(fetchRecord(token, GAME, s.Socket))).toBe("unreachable");
    expect(s.open()).toBe(0);
  });
});

describe("parseToken", () => {
  it("accepts what the extension copies, dropping anything extra", () => {
    expect(parseToken({ ...token, capturedAt: "2026-12-30" })).toEqual(token);
    expect(parseToken({ ...token, endpoint: "wss://engsbk.mahjongsoul.com:443/gateway" })).not.toBeNull();
  });
  it("reads the environment variable, or nothing", () => {
    expect(envToken(JSON.stringify(token))).toEqual(token);
    for (const text of [undefined, "", "secret", "{}"]) expect(envToken(text)).toBeNull();
  });
  it("refuses other servers and missing fields", () => {
    for (const endpoint of ["wss://evil.example/gateway", "ws://engs.mahjongsoul.com/", "wss://mahjongsoul.com.evil.example/", "wss://evilmahjongsoul.com/", "wss://a@engs.mahjongsoul.com/", "wss://engs.mahjongsoul.com:8080/", "nope"])
      expect(parseToken({ ...token, endpoint })).toBeNull();
    expect(parseToken({ ...token, token: "" })).toBeNull();
    expect(parseToken({ ...token, uid: undefined })).toBeNull();
    expect(parseToken({ ...token, type: "22" })).toBeNull();
    expect(parseToken("x")).toBeNull();
  });
});

describe("access", () => {
  const key = "ab".repeat(32);
  const req = (h: Record<string, string>) => ({ headers: new Headers(h) }) as unknown as Request;
  it("allows credentials only for Kai's pages", () => {
    expect(kaiCors(req({ origin: "https://kai.jong.pro" }))?.["Access-Control-Allow-Origin"]).toBe("https://kai.jong.pro");
    expect(kaiCors(req({ origin: "https://kai-edge.jong.pro" }))).not.toBeNull();
    for (const origin of ["https://log.jong.pro", "http://localhost:5173", "https://kai.jong.pro.evil.example", "null"]) expect(kaiCors(req({ origin }))).toBeNull();
    expect(kaiCors(req({}))).toBeNull();
  });
  it("reads the key cookie", () => {
    expect(keyOf(req({ cookie: `a=1; kai_majsoul=${key}; b=2` }))).toBe(key);
    expect(keyOf(req({ cookie: `xkai_majsoul=${key}` }))).toBeNull();
    expect(keyOf(req({ cookie: "kai_majsoul=short" }))).toBeNull();
    expect(keyOf(req({}))).toBeNull();
  });
});
