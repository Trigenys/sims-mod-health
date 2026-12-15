import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LibraryPage } from "./LibraryPage";
import { groupLibraryItems, libraryVisualGateway, type LocalLibraryItem } from "./library.gateway";

describe("LibraryPage", () => {
  it("uses the compact Library heading without redundant explanatory copy", async () => {
    render(<LibraryPage onOpenItem={vi.fn()} gateway={libraryVisualGateway} />);
    await screen.findByRole("button", { name: "Open MC Command Center" });
    expect(screen.queryByText(/These are the files found in your Mods folder/)).not.toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Filter by /)).toHaveLength(7);
    expect(screen.getByLabelText("Sort library")).toBeVisible();
    expect(screen.getByLabelText("Items per page")).toBeVisible();
  });

  it("paginates 10,000 actual items at 25/50/100 per page", async () => {
    const largeItems = Array.from({ length: 10000 }, (_, i) => ({
      ...libraryVisualGateway,
      id: "mod-" + i,
      canonicalName: "Mod Item " + String(i + 1).padStart(5, "0"),
      filenameAliases: ["mod_" + i + ".package"],
      creator: "Creator",
      category: "Gameplay",
      installedVersion: "1.0",
      latestVersion: "1.0",
      status: "Compatible" as const,
      tone: "healthy" as const,
      source: "Local only" as const,
      kind: "Package only" as const,
      identified: true,
      confidence: "exact" as const,
      enabled: true,
      dependencyCount: 0,
      whatItDoes: "Test item",
      dependencies: [],
      localFiles: ["mod_" + i + ".package"],
      evidence: [],
      relatedMods: []
    }));
    const largeGateway = {
      load: vi.fn().mockResolvedValue({
        hasInstallation: true,
        gameVersion: "1.128.90",
        modsRoot: "C:/Mods",
        indexedCount: 10000,
        items: largeItems
      })
    };

    render(<LibraryPage onOpenItem={vi.fn()} gateway={largeGateway} />);
    await screen.findByRole("button", { name: "Open Mod Item 00001" });
    expect(screen.getByText("Showing 1–50 of 10,000")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open Mod Item 00051" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Items per page"), { target: { value: "25" } });
    expect(screen.getByText("Showing 1–25 of 10,000")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Showing 26–50 of 10,000")).toBeVisible();
    expect(screen.getByRole("button", { name: "Open Mod Item 00026" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Items per page"), { target: { value: "100" } });
    expect(screen.getByText("Showing 1–100 of 10,000")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Search local filename"), { target: { value: "Mod Item 10000" } });
    expect(screen.getByRole("button", { name: "Open Mod Item 10000" })).toBeVisible();
  });
  it("searches canonical names and filename aliases, including unresolved files", async () => {
    render(<LibraryPage onOpenItem={vi.fn()} gateway={libraryVisualGateway} />);

    await screen.findByRole("button", { name: "Open MC Command Center" });
    const search = screen.getByLabelText("Search local filename");
    fireEvent.change(search, { target: { value: "CAS_Lighting_Golden.package" } });

    expect(screen.getByRole("button", { name: "Open CAS Lighting Override" })).toBeVisible();
    expect(screen.getByText("Not identified yet")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open MC Command Center" })).not.toBeInTheDocument();
  });

  it("filters identified and unknown inventory without hiding local usability", async () => {
    render(<LibraryPage onOpenItem={vi.fn()} gateway={libraryVisualGateway} />);

    await screen.findByRole("button", { name: "Open MC Command Center" });
    fireEvent.change(screen.getByLabelText("Filter by identification"), {
      target: { value: "Unknown" }
    });

    expect(screen.getByRole("button", { name: "Open CAS Lighting Override" })).toBeVisible();
    expect(screen.getByText("Local file · CAS_Lighting_Golden.package")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open Better BuildBuy" })).not.toBeInTheDocument();
  });

  it("shows an actionable empty state and can clear filters", async () => {
    render(<LibraryPage onOpenItem={vi.fn()} gateway={libraryVisualGateway} />);

    await screen.findByRole("button", { name: "Open MC Command Center" });
    fireEvent.change(screen.getByLabelText("Search local filename"), {
      target: { value: "definitely-not-installed" }
    });

    expect(screen.getByRole("heading", { name: "No matching items" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("button", { name: "Open MC Command Center" })).toBeVisible();
  });

  it.each([
    ["offline", "Online details are temporarily unavailable"],
    ["partial", "Some online details could not be loaded"],
    ["failure", "Online details could not be loaded"]
  ] as const)("keeps the local library visible in %s state", async (state, message) => {
    render(<LibraryPage onOpenItem={vi.fn()} registryState={state} gateway={libraryVisualGateway} />);

    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole("button", { name: "Open MC Command Center" })).toBeVisible();
  });

  it("keeps library rows keyboard focusable", async () => {
    render(<LibraryPage onOpenItem={vi.fn()} gateway={libraryVisualGateway} />);

    const row = await screen.findByRole("button", { name: "Open MC Command Center" });
    row.focus();

    expect(row).toHaveFocus();
  });
});


describe("canonical library grouping", () => {
  const match = {
    artifact_id: "artifact-a", mod_id: "mod-1", release_id: "release-1",
    deterministic: true, confidence: "exact", mod_name: "Example Mod",
    creator_name: "Creator", release_version: "1.0"
  };
  const file = (id: number, overrides: Partial<LocalLibraryItem> = {}): LocalLibraryItem => ({
    id, relativePath: "file-" + id + ".package", fileKind: "package",
    enabled: true, parseStatus: "ok", sizeBytes: 12, embeddedVersion: null,
    creatorHint: null, identityStatus: "exact", identity: match, ...overrides
  });
  const group = (items: LocalLibraryItem[]) => groupLibraryItems({
    hasInstallation: true, gameVersion: "1.119.0", modsRoot: "Mods",
    indexedCount: items.length, items
  });

  it("groups exact files of one release without losing paths", () => {
    const result = group([file(1), file(2, {
      relativePath: "core.ts4script", fileKind: "ts4script",
      identity: { ...match, artifact_id: "artifact-b" }
    })]);
    expect(result).toHaveLength(1);
    expect(result[0].canonicalName).toBe("Example Mod");
    expect(result[0].kind).toBe("Script mod");
    expect(result[0].localFiles).toEqual(["file-1.package", "core.ts4script"]);
  });

  it("keeps mixed releases, disabled files and inferred or ambiguous matches separate", () => {
    const result = group([
      file(1), file(2, { identity: { ...match, release_id: "release-2" } }),
      file(3, { enabled: false }),
      file(4, { identityStatus: "probable", identity: { ...match, deterministic: false, confidence: "high" } }),
      file(5, { identityStatus: "ambiguous", identity: null })
    ]);
    expect(result).toHaveLength(5);
    expect(result.filter(item => item.identified)).toHaveLength(3);
    expect(result.flatMap(item => item.localFiles)).toHaveLength(5);
  });
});


describe("live library health", () => {
  const identity = {
    artifact_id: "artifact-a", mod_id: "mod-a", release_id: "release-a",
    confidence: "exact", deterministic: true, release_version: "1.0"
  };
  const health = {
    release_id: "release-a", mod_id: "mod-a", state: "update_available",
    compatibility_state: "compatible", disputed: false, reason: "exact_patch_evidence",
    update: {
      available: true, target_version: "2.0", target_compatibility_state: "compatible",
      target_disputed: false, latest_version: "3.0", recommended_release_id: "release-b",
      recommended_version: "2.0", recommended_action: "upgrade"
    }
  };
  const file: LocalLibraryItem = {
    id: 1, relativePath: "a.package", fileKind: "package", enabled: true,
    parseStatus: "parsed", sizeBytes: 12, embeddedVersion: null, creatorHint: null,
    identityStatus: "exact", identity, health
  };
  const group = (items: LocalLibraryItem[]) => groupLibraryItems({
    hasInstallation: true, gameVersion: "1.119.0", modsRoot: "Mods",
    indexedCount: items.length, items
  });

  it("distinguishes newest published and recommended compatible versions", () => {
    const [item] = group([file]);
    expect(item.installedVersion).toBe("1.0");
    expect(item.latestVersion).toBe("3.0");
    expect(item.recommendedVersion).toBe("2.0");
    expect(item.status).toBe("Update available");
  });

  it("does not promote a probable identity or mismatched health", () => {
    expect(group([{ ...file, identityStatus: "probable" }])[0].health).toBeNull();
    expect(group([{ ...file, health: { ...health, mod_id: "other" } }])[0].status).toBe("Unknown");
  });

  it("does not advertise unverified newer releases as compatible updates", () => {
    const [item] = group([{ ...file, health: {
      ...health, update: { ...health.update, recommended_release_id: null,
        recommended_version: null, recommended_action: null }
    }}]);
    expect(item.status).toBe("Compatible");
    expect(item.recommendedVersion).toBeNull();
  });

  it("preserves confirmed incompatibility even with a replacement recommendation", () => {
    const [item] = group([{ ...file, health: { ...health, compatibility_state: "broken" } }]);
    expect(item.status).toBe("Broken");
    expect(item.recommendedVersion).toBe("2.0");
  });
});
