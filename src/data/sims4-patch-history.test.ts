import { describe, expect, it } from "vitest";
import { patchHistory, latestCatalogBuild, lookupOfficialBuild, lookupHistoricalBuild } from "./sims4-patch-history";

describe("offline game patch history", () => {
  it("preserves historical source precision and never guesses a suffix", () => {
    expect(patchHistory.archive).toHaveLength(186);
    expect(patchHistory.coverage).toBe("partial");
    expect(lookupOfficialBuild("1.113.297", "windows")).toBeNull();
    expect(lookupOfficialBuild("1.113.297.1230", "windows")).toBeNull();
    expect(lookupOfficialBuild("1.113.297.1020", "windows")?.released_on).toBe("2025-03-20");
  });
  it("keeps historical and latest official builds separate by platform", () => {
    expect(latestCatalogBuild("windows")?.version).toBe("1.130.84.1020");
    expect(latestCatalogBuild("mac")?.version).toBe("1.130.84.1220");
    expect(lookupOfficialBuild("1.123.80.1020", "windows")).toBeNull();
    expect(lookupOfficialBuild("1.123.85.1020", "windows")).not.toBeNull();
  });
});

 describe("historical offline identification", () => {
  it("uses full community archive without making it official", () => {
    expect(lookupHistoricalBuild("1.0.625.10", "windows")?.status).toBe("community_reported");
    const disputed = lookupHistoricalBuild("1.7.65.1020", "windows");
    expect(disputed?.status).toBe("disputed");
    expect(disputed?.dates).toEqual(["2015-05-15", "2015-05-16"]);
    expect(disputed?.sourceUrls).toHaveLength(2);
    expect(lookupOfficialBuild("1.112.519.1020", "windows")?.released_on).toBe("2025-01-28");
    expect(lookupHistoricalBuild("1.54.120.1020", "mac")?.status).toBe("disputed");
    expect(lookupHistoricalBuild("1.54.120.1220", "mac")?.status).toBe("disputed");
    expect(lookupOfficialBuild("1.54.120.1020", "mac")).toBeNull();
    expect(lookupHistoricalBuild("1.113.297", "windows")).toBeNull();
    expect(lookupHistoricalBuild("1.130.84.1020", "windows")?.status).toBe("official");
    expect(lookupHistoricalBuild("9.9.9.9", "windows")).toBeNull();
  });
});
