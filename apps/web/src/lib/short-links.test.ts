import { describe, expect, it } from "vitest";
import { cors } from "./short-links";

const req = (origin: string) => new Request("https://log.jong.pro/api/short", { headers: { origin } });

describe("short link origins", () => {
  it("lets both Kai sites and local Kai create links", () => {
    for (const o of ["https://kai.jong.pro", "https://kai-edge.jong.pro", "http://localhost:5173"]) expect(cors(req(o))["Access-Control-Allow-Origin"]).toBe(o);
  });
  it("refuses other sites, which may still read", () => {
    for (const o of ["https://example.com", "https://kai-edge.jong.pro.evil.example", "null"]) {
      expect(cors(req(o))["Access-Control-Allow-Origin"]).toBeUndefined();
      expect(cors(req(o), true)["Access-Control-Allow-Origin"]).toBe("*");
    }
  });
});
