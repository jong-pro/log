import { describe, expect, it } from "vitest";
import { toToast, withVerdict } from "./notices";
import { CONNECT_URL } from "./protocol";

const base = "https://log.jong.pro";
const finished = {
  log: "2026110704gm-0009-0000-0000abcd",
  lobby: 0,
  uname: ["me", "b", "c", "d"],
  sc: [450, 65, 250, 5, 200, -20, 100, -50],
};

describe("withVerdict", () => {
  it("marks finished public ranked games eligible", () => {
    const [e] = withVerdict([finished], Date.now());
    expect(e!.eligible).toBe(true);
  });
  it("leaves private-lobby games out", () => {
    const [e] = withVerdict([{ ...finished, lobby: 1234 }], Date.now());
    expect(e!.eligible).toBe(false);
  });
});

describe("toToast", () => {
  it("links the offline toast to the app's connect screen", () => {
    expect(toToast({ kind: "offline" }, [], base).href).toBe(CONNECT_URL);
  });
  it("describes a submitted game with place and points", () => {
    const toast = toToast({ kind: "one", log: finished.log, name: "me" }, [finished], base);
    expect(toast.body).toContain("+65.0");
    expect(toast.href).toMatch(/\/tenhou\/me$/);
  });
});
