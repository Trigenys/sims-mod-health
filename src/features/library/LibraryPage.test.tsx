import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LibraryPage } from "./LibraryPage";
import { groupLibraryItems, libraryVisualGateway, type LocalLibraryItem } from "./library.gateway";

describe("LibraryPage", () => {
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
