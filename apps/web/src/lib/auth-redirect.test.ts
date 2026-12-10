import { describe, expect, it } from "vitest";
import { callbackDestination } from "./auth-redirect";

const o = "https://log.jong.pro";

describe("callbackDestination", () => {
  it("keeps the query of next (extension and Android connect pages)", () => {
    expect(callbackDestination(o, "en", "/en/extension/connect?app=android", true).href).toBe(`${o}/en/extension/connect?app=android`);
    expect(callbackDestination(o, "ja", "/ja/extension/connect?ext=abcdefghijklmnopabcdefghijklmnop", true).search).toBe("?ext=abcdefghijklmnopabcdefghijklmnop");
  });
  it("falls back to welcome for missing, other-locale or off-site next", () => {
    expect(callbackDestination(o, "en", "", true).href).toBe(`${o}/en/welcome`);
    expect(callbackDestination(o, "en", "/ja/settings", true).href).toBe(`${o}/en/welcome`);
    expect(callbackDestination(o, "en", "//evil.example/en/x", true).href).toBe(`${o}/en/welcome`);
    expect(callbackDestination(o, "en", "/en/\\evil.example", true).href).toBe(`${o}/en/welcome`);
  });
  it("sends failures to sign-in with an error", () => {
    expect(callbackDestination(o, "en", "/en/extension/connect?app=android", false).href).toBe(`${o}/en/signin?error=generic`);
  });
});
