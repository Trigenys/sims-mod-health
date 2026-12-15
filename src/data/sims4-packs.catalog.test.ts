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

  it("falls back safely to the raw pack code without fabricating metadata for unknown codes", () => {
    expect(lookupSims4Pack("EP99")).toBeNull();
    expect(formatPackDisplayName("EP99", "fr")).toBe("EP99");
    expect(formatPackSummary("EP99", "en")).toBeNull();
    expect(inferPackCategoryFromCode("EP99")).toBe("expansion");
    expect(inferPackCategoryFromCode("GP99")).toBe("game");
    expect(inferPackCategoryFromCode("UNKNOWN")).toBeNull();
  });
});
