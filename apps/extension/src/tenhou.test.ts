import { describe, expect, it } from "vitest";
import { classify, isFinished, readSlots, resultOf, roomLabel, type Entry } from "./tenhou";

// Synthetic entries in the client's format (no real logs or players).
const slot = (log: string, uname: string[], sc: string, lobby = 0) => JSON.stringify({ type: 1, lobby, log, oya: 0, uname, sc });
const store: Record<string, string> = {
  log0: slot("2026110704gm-0009-0000-0000abcd", ["Alice", "Bob", "Carol", "Dave"], "225,-17.5,145,-35.5,266,6.6,364,46.4"),
  log1: slot("2026110705gm-00a9-0000-0000abce", ["Bob", "Carol", "Dave", "Eve"], "300,30,250,5,250,-15,200,-20"),
  log2: slot("2026110706gm-0009-1234-0000abcf", ["Alice", "Bob", "Carol", "Dave"], "250,5,250,5,250,-5,250,-5", 1234),
  log3: "not json",
  lognext: "4",
};
const get = (k: string) => store[k] ?? null;

describe("tenhou local game list", () => {
  it("reads valid slots and skips broken ones", () => {
    const e = readSlots(get);
    expect(e.map((x) => x.log)).toEqual(["2026110704gm-0009-0000-0000abcd", "2026110705gm-00a9-0000-0000abce", "2026110706gm-0009-1234-0000abcf"]);
    expect(e[0]!.sc).toHaveLength(8);
  });

  it("keeps public ranked games, splits mine from other accounts, skips handled", () => {
    const e = readSlots(get);
    const { mine, others } = classify(e, new Set(), "Alice");
    expect(mine.map((x) => x.log)).toEqual(["2026110704gm-0009-0000-0000abcd"]); // private lobby game excluded
    expect(others.map((x) => x.log)).toEqual(["2026110705gm-00a9-0000-0000abce"]);
    expect(classify(e, new Set(["2026110704gm-0009-0000-0000abcd"]), "Alice").mine).toEqual([]);
  });

  it("derives placement from ±pt (uma included)", () => {
    const [e] = readSlots(get) as [Entry];
    expect(resultOf(e, "Alice")).toEqual({ place: 3, pt: -17.5 });
    expect(resultOf(e, "Dave")).toEqual({ place: 1, pt: 46.4 });
    expect(resultOf(e, "Zed")).toBeNull();
  });

  it("labels rooms in Tenhou style", () => {
    expect(roomLabel("2026110704gm-0009-0000-0000abcd")).toBe("四般南");
    expect(roomLabel("2026110705gm-00a9-0000-0000abce")).toBe("四鳳南");
    expect(roomLabel("2026110705gm-00b9-0000-0000abce")).toBe("三鳳南");
  });

  it("skips games that are still being played (slot written at game start, scores filled at the end)", () => {
    const started: Entry = { log: "2026120206gm-0099-0000-0000aaaa", lobby: 0, uname: ["Alice", "Bob", "Carol", ""], sc: [] };
    const finished: Entry = { ...started, sc: [350, 45, 300, 0, 400, -45] };
    expect(isFinished(started)).toBe(false);
    expect(isFinished({ ...started, sc: [350, 45, 300] })).toBe(false);
    expect(isFinished(finished)).toBe(true); // three-player game: three score pairs
    expect(isFinished({ ...started, sc: [350, 0, 350, 0, 350, 0] })).toBe(false); // starting placeholders
    expect(classify([started], new Set(), "Alice").mine).toEqual([]);
    expect(classify([finished], new Set(), "Alice").mine).toEqual([finished]);
  });
});
