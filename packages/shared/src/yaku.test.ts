import { describe, expect, it } from "vitest";
import { bigHandClass, bigHandLabel, describeBigHand, roundLabel, yakuName } from "./yaku";

describe("big hands", () => {
  it("names yaku in both languages, keeping unknown keys", () => {
    expect(yakuName("chinitsu", "en")).toBe("Chinitsu");
    expect(yakuName("chinitsu", "ja")).toBe("清一色");
    expect(yakuName("tenhou_99", "ja")).toBe("tenhou_99");
  });
  it("labels rounds", () => {
    expect(roundLabel(2, 0, "en")).toBe("East 3");
    expect(roundLabel(4, 2, "en")).toBe("South 1, 2 honba");
    expect(roundLabel(4, 2, "ja")).toBe("南1局2本場");
  });
  it("describes yakuman, kazoe and baiman", () => {
    expect(describeBigHand({ round: 2, honba: 0, by: "ron", points: 64000, yakuman: ["daisangen", "tsuuiisou"] }, "ja"))
      .toEqual(["役満 ×2: 大三元 · 字一色", "東3局 · ロン · 64,000"]);
    const kazoe = { round: 6, honba: 0, by: "tsumo" as const, points: 32000, han: 13, yaku: [["chinitsu", 6], ["dora", 7]] as [string, number][] };
    expect(describeBigHand(kazoe, "en")).toEqual(["Kazoe yakuman · 13 han", "Chinitsu 6 · Dora 7", "South 3 · tsumo · 32,000"]);
    expect(bigHandClass(kazoe)).toBe(3);
    expect(describeBigHand({ round: 4, honba: 1, by: "ron", points: 16000, han: 8, yaku: [["riichi", 1], ["dora", 7]] }, "ja"))
      .toEqual(["倍満 · 8翻", "立直 1 · ドラ 7", "南1局1本場 · ロン · 16,000"]);
    expect(bigHandLabel(2, "en")).toBe("Sanbaiman");
  });
});
