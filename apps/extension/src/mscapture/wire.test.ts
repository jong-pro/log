import { describe, expect, it } from "vitest";
import { decode, parseFrame, replyRules, SENSITIVE, strictRules, toJson } from "./wire";

// Minimal protobuf encoder for synthetic frames.
const te = new TextEncoder();
function vint(n: number): number[] {
  const out: number[] = [];
  let v = BigInt(n);
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) b |= 0x80;
    out.push(b);
  } while (v > 0n);
  return out;
}
const fNum = (f: number, n: number) => [...vint((f << 3) | 0), ...vint(n)];
const fBytes = (f: number, b: Uint8Array | number[]) => [...vint((f << 3) | 2), ...vint(b.length), ...b];
const fStr = (f: number, s: string) => fBytes(f, [...te.encode(s)]);
const msg = (...parts: number[][]) => new Uint8Array(parts.flat());
const wrapper = (name: string, data: Uint8Array) => msg(fStr(1, name), fBytes(2, [...data]));

const UUID = "251203-0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9";
const TOKEN = "f3a9c2e17b4d4e0a9c1b2d3e4f5a6b7c8d9e0f1a";

describe("mahjong soul capture wire decoder", () => {
  it("splits request, response and notification frames", () => {
    const req = new Uint8Array([2, 7, 0, ...wrapper(".lq.Lobby.fetchGameRecord", msg(fStr(1, UUID)))]);
    const f = parseFrame(req)!;
    expect(f.kind).toBe("request");
    expect(f.index).toBe(7);
    expect(f.name).toBe(".lq.Lobby.fetchGameRecord");
    const note = parseFrame(new Uint8Array([1, ...wrapper(".lq.NotifyGameEndResult", msg(fNum(1, 3)))]))!;
    expect(note.kind).toBe("notify");
    expect(note.index).toBeNull();
    expect(parseFrame(new Uint8Array([9, 1, 2]))).toBeNull();
  });

  it("keeps game uuids but masks tokens in requests", () => {
    // like ReqAuthGame { account_id 1, token 2, game_uuid 3 }
    const body = msg(fNum(1, 1234567), fStr(2, TOKEN), fStr(3, UUID));
    const json = JSON.stringify(toJson(body, strictRules));
    expect(json).toContain(UUID);
    expect(json).toContain("1234567");
    expect(json).not.toContain(TOKEN);
    expect(json).not.toContain(TOKEN.slice(0, 12));
  });

  it("keeps nicknames in replies, masks long strings and URLs", () => {
    // like a record header: uuid 1, accounts 11 { account_id 1, seat 2, nickname 3 }, plus a signed data_url
    const head = msg(fStr(1, UUID), fBytes(11, [...msg(fNum(1, 42), fNum(2, 0), fStr(3, "雀士ネコ"))]));
    const res = msg(fBytes(3, [...head]), fStr(5, `https://example.invalid/records/${UUID}?sig=${TOKEN}`));
    const json = JSON.stringify(toJson(res, replyRules));
    expect(json).toContain("雀士ネコ");
    expect(json).toContain(UUID);
    expect(json).not.toContain(TOKEN);
    expect(json).toContain("https://example.invalid/…[redacted");
  });

  it("flags sensitive methods", () => {
    for (const m of [".lq.Lobby.oauth2Login", ".lq.Lobby.login", ".lq.Lobby.heatbeat", ".lq.Lobby.fetchMailInfo", ".lq.Lobby.sendClientMessage"]) {
      expect(SENSITIVE.test(m)).toBe(true);
    }
    for (const m of [".lq.Lobby.fetchGameRecord", ".lq.Lobby.fetchGameRecordList", ".lq.FastTest.authGame"]) {
      expect(SENSITIVE.test(m)).toBe(false);
    }
  });

  it("rejects malformed messages instead of guessing", () => {
    expect(() => decode(new Uint8Array([0x0a, 0x05, 0x01]))).toThrow();
  });
});
