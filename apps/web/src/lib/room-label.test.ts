import { describe, expect, it } from "vitest";
import { roomLabel } from "./room-label";

describe("roomLabel", () => {
  const base = { players: 4, lobby: "ippan", length: "south", speed: "normal", aka: true, kuitan: true };
  it("writes Tenhou's own Japanese code", () => {
    expect(roomLabel(base, "ja")).toBe("四般南喰赤");
    expect(roomLabel({ ...base, players: 3, lobby: "joukyuu", length: "east", speed: "fast" }, "ja")).toBe("三上東喰赤速");
    expect(roomLabel({ ...base, aka: false, kuitan: false }, "ja")).toBe("四般南");
    expect(roomLabel({ ...base, kuitan: false }, "ja")).toBe("四般南赤");
  });
  it("uses the English UI translation's wording with 4P/3P", () => {
    expect(roomLabel(base, "en")).toBe("4P Ippan Hanchan");
    expect(roomLabel({ ...base, players: 3, lobby: "joukyuu", length: "east", speed: "fast" }, "en")).toBe("3P Joukyuu Tonpu Fast");
    expect(roomLabel({ ...base, lobby: "houou", aka: false }, "en")).toBe("4P Houou Hanchan Akanashi");
    expect(roomLabel({ ...base, aka: false, kuitan: false }, "en")).toBe("4P Ippan Hanchan Nashinashi");
    expect(roomLabel({ ...base, kuitan: false }, "en")).toBe("4P Ippan Hanchan Kuinashi");
  });
});
