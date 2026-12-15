import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HealthPage } from "./HealthPage";
import type { GameContentGateway } from "../game-content/gameContent.gateway";
import {
  gameContentVisualHealth,
  gameContentVisualInventory,
  providerVisualCapability,
  providerVisualSession
} from "../game-content/gameContent.visual";
import type { OverviewGateway } from "../overview/overview.gateway";
import type { OverviewSnapshot } from "../overview/overview.types";

const snapshot: OverviewSnapshot = {
  hasInstallation: true,
  gameVersion: "1.127.80.1020",
  platform: "windows",
  indexedCount: 12,
  healthScore: 82,
  healthScoreExplanation: "Evidence based.",
  healthCounts: {
    healthy: 8,
    updates: 1,
    conflicts: 2,
    unknown: 1
  },
  conflictAggregation: {
    exactDuplicateGroupCount: 1,
    potentialConflictGroupCount: 1,
    attentionGroupCount: 1,
    rawOverlapPairCount: 4,
    suppressedDuplicateOverlapPairCount: 1,
    potentialConflictGroups: [
      {
        classification: "potentialConflictGroup",
        confidence: "low",
        countsTowardAttention: false,
        fileIds: [10, 11, 12],
        relativePaths: [
          "CreatorA/eyes.package",
          "CreatorB/eyes-overlay.package",
          "CreatorC/eyes-default.package"
        ],
        overlapPairCount: 3,
        sharedResourceCount: 7,
        sampleResourceKeys: [
          { resourceType: 3451, group: 0, instance: 42 }
        ],
        sampleOverlapPairs: [
          {
            classification: "potentialConflict",
            leftFileId: 10,
            leftRelativePath: "CreatorA/eyes.package",
            rightFileId: 11,
            rightRelativePath: "CreatorB/eyes-overlay.package",
            sharedResourceCount: 3,
            sampleResourceKeys: [
              { resourceType: 3451, group: 0, instance: 42 }
            ]
          }
        ]
      }
    ]
  },
  attentionCount: 3,
  attention: [
    {
      name: "A",
      creator: "Registry health",
      detail: "Update available.",
      badge: "Update",
      tone: "update"
    },
    {
      name: "B",
      creator: "Local scan",
      detail: "2 exact copies share a SHA-256 fingerprint.",
      badge: "Duplicate",
      tone: "warning"
    },
    {
      name: "C",
      creator: "Registry health",
      detail: "No current evidence.",
      badge: "Unknown",
      tone: "muted"
    }
  ],
  installation: {
    scriptMods: 3,
    packageFiles: 9,
    unidentified: 1,
    exactDuplicates: 1
  },
  registryState: "ready",
  registryDetail: "Current",
  scan: {
    scanSessionId: 1,
    status: "completed",
    startedAt: null,
    completedAt: null,
    filesSeen: 12,
    filesHashed: 2,
    filesSkipped: 10,
    observations: 0,
    stale: false,
    partial: false
  }
};

const gateway: OverviewGateway = {
  load: vi.fn().mockResolvedValue(snapshot),
  scanCurrent: vi.fn().mockResolvedValue(undefined),
  scanSelected: vi.fn().mockResolvedValue(false),
  subscribeProgress: vi.fn().mockResolvedValue(() => undefined)
};

function contentGateway(): GameContentGateway {
  return {
    loadHealth: vi.fn().mockResolvedValue(gameContentVisualHealth),
    refreshInventory: vi.fn().mockResolvedValue(gameContentVisualInventory),
    loadCapability: vi.fn().mockResolvedValue(providerVisualCapability),
    startProviderUpdate: vi.fn().mockImplementation((kind, id) =>
      Promise.resolve(providerVisualSession(kind, id))
    ),
    verifyProviderUpdate: vi.fn().mockImplementation((sessionId) =>
      Promise.resolve({
        session: {
          ...providerVisualSession("pack", "EP17"),
          id: sessionId,
          state: "verified"
        },
        gameContentHealth: gameContentVisualHealth
      })
    )
  };
}

describe("HealthPage", () => {
  it("combines Game, Pack and Mod findings and filters one update queue", async () => {
    render(<HealthPage gateway={gateway} contentGateway={contentGateway()} />);

    expect(await screen.findByRole("heading", { name: "Health" })).toBeVisible();
    expect(screen.getByText("The Sims 4")).toBeVisible();
    expect(screen.getByText("EP17")).toBeVisible();
    expect(screen.getByText("A")).toBeVisible();
    expect(screen.getByText("B")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Updates/ }));
    expect(screen.getByText("The Sims 4")).toBeVisible();
    expect(screen.getByText("EP17")).toBeVisible();
    expect(screen.getByText("A")).toBeVisible();
    expect(screen.queryByText("B")).not.toBeInTheDocument();
    expect(screen.getByText("16 packs current")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Mods" }));
    expect(screen.getByText("A")).toBeVisible();
    expect(screen.queryByText("EP17")).not.toBeInTheDocument();
  });

  it("filters and sorts the semantic findings table", async () => {
    render(<HealthPage gateway={gateway} contentGateway={contentGateway()} />);
    const table = await screen.findByRole("table", { name: "Health findings" });
    expect(within(table).getAllByRole("columnheader")).toHaveLength(5);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search findings" }), { target: { value: "EP17" } });
    expect(within(table).getByText("EP17")).toBeVisible();
    expect(within(table).queryByText("A")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search findings" }), { target: { value: "unmatched-xyz" } });
    expect(screen.getByText("No matching findings")).toBeVisible();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search findings" }), { target: { value: "" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "name" } });
    expect(within(screen.getByRole("table", { name: "Health findings" })).getAllByRole("rowheader")[0]).toHaveTextContent("A");
  });

  it("keeps Health focused on five action tabs without duplicating Overview", async () => {
    render(<HealthPage gateway={gateway} contentGateway={contentGateway()} />);
    await screen.findByRole("table", { name: "Health findings" });
    expect(screen.queryByRole("button", { name: "Library health" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Everything to review" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Updates/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Conflicts/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "Diagnostics" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Recovery" })).toBeVisible();
  });

  it("opens pack evidence progressively with official catalog metadata and keeps provider action contextual", async () => {
    const content = contentGateway();
    render(<HealthPage gateway={gateway} contentGateway={content} initialTab="updates" />);

    const pack = await screen.findByText("EP17");
    const card = pack.closest("tr");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText("Life & Death")).toBeVisible();
    fireEvent.click(within(card as HTMLElement).getByRole("button", { name: "Review details" }));

    const drawer = screen.getByRole("dialog", { name: /Life & Death.*EP17/ });
    expect(within(drawer).getByText("Installed locally")).toBeVisible();
    expect(within(drawer).getByText("Minimum game build")).toBeVisible();
    expect(within(drawer).getByText("1.128.90.1030")).toBeVisible();

    fireEvent.click(within(drawer).getByRole("button", { name: "Open EA app to update" }));
    expect(content.startProviderUpdate).toHaveBeenCalledWith("pack", "EP17");
  });

  it("groups possible file interactions and exposes sampled evidence without adding them to Needs attention", async () => {
    render(
      <HealthPage
        gateway={gateway}
        contentGateway={contentGateway()}
        initialTab="conflicts"
      />
    );

    expect(await screen.findByText("Possible interaction across 3 files")).toBeVisible();
    expect(screen.getByText("Needs more evidence")).toBeVisible();
    expect(screen.getByText("Low confidence")).toBeVisible();

    const possible = screen.getByText("Possible interaction across 3 files");
    const card = possible.closest("tr");
    expect(card).not.toBeNull();
    fireEvent.click(within(card as HTMLElement).getByRole("button", { name: "Review evidence" }));

    const drawer = screen.getByRole("dialog", { name: "Possible interaction evidence" });
    expect(within(drawer).getByText("File-pair observations")).toBeVisible();
    expect(within(drawer).getAllByText("CreatorA/eyes.package")[0]).toBeVisible();
    expect(within(drawer).getAllByText("CreatorB/eyes-overlay.package")[0]).toBeVisible();
    expect(within(drawer).getByText("3 shared game resources")).toBeVisible();
  });

  it("opens exact duplicate file paths and actionable guidance from a Duplicate finding", async () => {
    const loadLocalSnapshot = vi.fn().mockResolvedValue({
      hasInstallation: true,
      installationId: 1,
      gameVersion: "1.127.80.1020",
      modsRoot: "C:\\Mods",
      indexedCount: 2,
      items: [
        {
          id: 1,
          relativePath: "FolderA\\B.package",
          fileKind: "package",
          enabled: true,
          parseStatus: "parsed",
          sizeBytes: 20480,
          sha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          embeddedVersion: null,
          creatorHint: null,
          identityStatus: "unresolved",
          identity: null
        },
        {
          id: 2,
          relativePath: "FolderB\\B.package",
          fileKind: "package",
          enabled: true,
          parseStatus: "parsed",
          sizeBytes: 20480,
          sha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          embeddedVersion: null,
          creatorHint: null,
          identityStatus: "unresolved",
          identity: null
        }
      ]
    });

    render(
      <HealthPage
        gateway={gateway}
        contentGateway={contentGateway()}
        loadLocalSnapshot={loadLocalSnapshot}
      />
    );

    const dupRow = (await screen.findByText("B")).closest("tr");
    expect(dupRow).not.toBeNull();
    fireEvent.click(within(dupRow as HTMLElement).getByRole("button", { name: "View copies" }));

    const drawer = await screen.findByRole("dialog", { name: "Exact duplicate files" });
    expect(await within(drawer).findByText("FolderA\\B.package")).toBeVisible();
    expect(within(drawer).getByText("FolderB\\B.package")).toBeVisible();
    expect(within(drawer).getByText(/Keep one copy/)).toBeVisible();
  });

  it("treats recovery as a Health subview rather than primary navigation", async () => {
    render(
      <HealthPage
        gateway={gateway}
        contentGateway={contentGateway()}
        initialTab="recovery"
      />
    );

    expect(await screen.findByText("Restore points are created only when needed.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Recovery" })).toHaveAttribute("aria-current", "page");
  });
});
