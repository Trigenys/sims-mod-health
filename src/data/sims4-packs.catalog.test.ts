import { describe, expect, it } from "vitest";
import {
  formatPackDisplayName,
  formatPackSummary,
  inferPackCategoryFromCode,
  lookupSims4Pack
} from "./sims4-packs.catalog";

describe("sims4-packs.catalog", () => {
  it("resolves official EN and FR pack names, categories and release years offline", () => {
    const ep17 = lookupSims4Pack("EP17");
    expect(ep17).not.toBeNull();
    expect(ep17?.category).toBe("expansion");
    expect(ep17?.releaseYear).toBe(2024);
    expect(formatPackDisplayName("EP17", "en")).toBe("Life & Death");
    expect(formatPackDisplayName("EP17", "fr")).toBe("À la vie, à la mort");
    expect(formatPackSummary("EP17", "fr")).toContain("Ravenwood");
  });

  it("covers all 119 mapped DLC codes through December 2026 without guessing missing SP categories", () => {
    const codes = [...Array.from({ length: 21 }, (_, i) => `EP${String(i + 1).padStart(2, "0")}`), ...Array.from({ length: 12 }, (_, i) => `GP${String(i + 1).padStart(2, "0")}`), ...Array.from({ length: 87 }, (_, i) => `SP${String(i + 1).padStart(2, "0")}`).filter(code => code !== "SP19" && code !== "SP27"), "FP01"];
    expect(codes).toHaveLength(119);
    for (const code of codes) {
      const pack = lookupSims4Pack(code);
      expect(pack, code).not.toBeNull();
      expect(pack?.summaryFr.length, code).toBeGreaterThan(0);
      expect(pack?.summaryEn.length, code).toBeGreaterThan(0);
    }
    expect(formatPackDisplayName("EP21", "fr")).toBe("Héritage et royauté");
    expect(formatPackDisplayName("SP85", "fr")).toBe("Kit Dressing de rêve");
    expect(inferPackCategoryFromCode("SP99")).toBeNull();
    expect(lookupSims4Pack("SP19")).toBeNull();
  });

  it("falls back safely to the raw pack code without fabricating metadata for unknown codes", () => {
    expect(lookupSims4Pack("EP99")).toBeNull();
    expect(formatPackDisplayName("EP99", "fr")).toBe("EP99");
    expect(formatPackSummary("EP99", "en")).toBeNull();
    expect(inferPackCategoryFromCode("EP99")).toBe("expansion");
    expect(inferPackCategoryFromCode("GP99")).toBe("game");
    expect(inferPackCategoryFromCode("UNKNOWN")).toBeNull();
  });
});
