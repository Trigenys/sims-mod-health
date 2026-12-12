import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { RecommendedDownloadPanel } from "./RecommendedDownloadPanel";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

describe("RecommendedDownloadPanel", () => {
  beforeEach(() => { vi.mocked(invoke).mockReset(); });

  it("queues reviewed artifact identity and digest, not a renderer-provided URL", async () => {
    const sha256 = "a".repeat(64);
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "list_recommended_downloads") return {
        installationId: 1, patchVersion: "1.119.0.0", recommendedMods: 1,
        offers: [{ artifactId: "asset", releaseId: "release", modName: "Example", version: "2",
          filename: "mod.zip", sourceUrl: "https://github.com/o/r/releases/download/v/mod.zip", sha256 }]
      };
      if (command === "enqueue_recommended_downloads") return [{ artifactId: "asset", queued: true, error: null }];
      throw new Error("unexpected command");
    });
    const onQueued = vi.fn(async () => {});
    render(<RecommendedDownloadPanel onQueued={onQueued} />);
    fireEvent.click(screen.getByRole("button", { name: "Find recommended downloads" }));
    fireEvent.click(await screen.findByRole("button", { name: "Select all offered files" }));
    fireEvent.click(screen.getByRole("button", { name: /Queue recommended files/ }));
    await waitFor(() => expect(onQueued).toHaveBeenCalledOnce());
    expect(invoke).toHaveBeenCalledWith("enqueue_recommended_downloads", { request: {
      installationId: 1, patchVersion: "1.119.0.0", targetPatch: null,
      selections: [{ artifactId: "asset", releaseId: "release", sha256 }]
    } });
  });
});
