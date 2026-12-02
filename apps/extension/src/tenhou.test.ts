import { describe, expect, it } from "vitest";
import { classify, myName, FAST_MAX_MS, FAST_MS, isFinished, isOver, pollDelay, startHour, readSlots, resultOf, roomLabel, SLOW_MS, type Entry } from "./tenhou";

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
    const soon = Date.UTC(2026, 11, 1, 21, 30); // 06:30 JST, during the game's start hour
    expect(classify([started], new Set(), "Alice", soon).mine).toEqual([]);
    expect(classify([finished], new Set(), "Alice", soon).mine).toEqual([finished]);
  });

  it("polls fast only while a game started this session is unfinished", () => {
    const playing: Entry = { log: "2026120206gm-0009-0000-0000bbbb", lobby: 0, uname: ["Alice", "Bob", "Carol", "Dave"], sc: [] };
    const done: Entry = { ...playing, sc: [300, 30, 250, 5, 250, -15, 200, -20] };
    const now = Date.UTC(2026, 11, 1, 21, 30); // 06:30 JST on Dec 2, in the game's start hour
    expect(pollDelay([done], new Set(), new Map(), now)).toBe(SLOW_MS);
    expect(pollDelay([playing], new Set(), new Map([[playing.log, now]]), now)).toBe(FAST_MS);
    // unfinished on the first scan (ended while disconnected): ignored
    expect(pollDelay([playing], new Set([playing.log]), new Map([[playing.log, now]]), now)).toBe(SLOW_MS);
    // never finished after the cap: back to slow
    expect(pollDelay([playing], new Set(), new Map([[playing.log, now - FAST_MAX_MS - 1]]), now)).toBe(SLOW_MS);
    // private-lobby games don't count
    expect(pollDelay([{ ...playing, log: "2026120206gm-0009-1234-0000bbbb", lobby: 1234 }], new Set(), new Map(), now)).toBe(SLOW_MS);
  });

  it("submits a score-less game once it must be over (ended while disconnected)", () => {
    const e: Entry = { log: "2026120206gm-0009-0000-0000cccc", lobby: 0, uname: ["Alice", "Bob", "Carol", "Dave"], sc: [] };
    expect(startHour(e.log)).toBe(Date.UTC(2026, 11, 1, 21)); // 06:00 JST = 21:00 UTC the day before
    expect(isOver(e, Date.UTC(2026, 11, 1, 23, 59))).toBe(false);
    expect(isOver(e, Date.UTC(2026, 11, 2, 0, 0))).toBe(true);
    expect(classify([e], new Set(), "Alice", Date.UTC(2026, 11, 2, 1)).mine).toEqual([e]);
    // and fast polling stops for it at the same point
    expect(pollDelay([e], new Set(), new Map([[e.log, Date.UTC(2026, 11, 1, 23)]]), Date.UTC(2026, 11, 2, 0, 1))).toBe(SLOW_MS);
  });
  it("counts games by any linked name as mine (alts, D-066)", () => {
    const at = (log: string, uname: string[]): Entry => ({ log, lobby: 0, uname, sc: [250, 50, 250, 10, 250, -20, 250, -40] });
    const main = at("2026110704gm-0009-0000-0000aaaa", ["Alice", "B", "C", "D"]);
    const alt = at("2026110705gm-0009-0000-0000bbbb", ["X", "Alice2", "C", "D"]);
    const other = at("2026110706gm-0009-0000-0000cccc", ["X", "Y", "C", "D"]);
    const { mine, others } = classify([main, alt, other], new Set(), ["Alice", "Alice2"], Date.UTC(2026, 11, 2));
    expect(mine).toEqual([main, alt]);
    expect(others).toEqual([other]);
    expect(myName(alt, ["Alice", "Alice2"])).toBe("Alice2");
  });
});
