import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { UpdateReviewPanel } from "./UpdateReviewPanel";
import { findLibraryItem } from "./library.fixture";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const sha256 = "a".repeat(64);
const item = {
  ...findLibraryItem("mccc"), liveInventory: true,
  localFiles: ["core.package"],
  sourceBindingFiles: [{ installationId: 1, fileId: 2, relativePath: "core.package", sha256, sourceUrl: null }]
};
const member = { relativePath: "core.package", sha256, role: "exclusive", indexMatches: true };
const manifest = { id: 8, installationId: 1, revision: 1, name: item.canonicalName, members: [member] };
const local = { hasInstallation: true, installationId: 1, gameVersion: "1.119.0", modsRoot: "Mods", indexedCount: 1,
  items: [{ id: 2, relativePath: "core.package", fileKind: "package", enabled: true, sha256 }] };

describe("UpdateReviewPanel", () => {
  beforeEach(() => { vi.mocked(invoke).mockReset(); });

  it("uses saved revision and prepared archive, keeps complete removal opt-in", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "get_local_library_snapshot") return local;
      if (command === "list_ownership_manifests") return [manifest];
      if (command === "list_bulk_preparation") return [{ id: 4, filename: "new.zip", state: "ready_for_review", inboxId: "1-2-3", inspectionId: "4-5-6" }];
      if (command === "preview_installation_plan") return { blocked: true, reviewToken: "test-token", requiresLiveValidation: true, ignoredArchiveEntries: [],
        items: [{ relativePath: "core.package", action: "blocked", reason: "protected_member" }] };
      throw new Error("unexpected command");
    });
    render(<UpdateReviewPanel item={item} />);
    fireEvent.click(screen.getByRole("button", { name: "Load local update review" }));
    fireEvent.change(await screen.findByLabelText("Saved file ownership"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Prepared replacement archive"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview file operations" }));
    await screen.findByText("Plan contains blocked operations");
    expect(invoke).toHaveBeenCalledWith("preview_installation_plan", { request: {
      installationId: 1, manifestId: 8, expectedRevision: 1, inboxId: "1-2-3", inspectionId: "4-5-6",
      targetPrefix: "", completeReplacement: false
    }});
    expect(screen.getByRole("button", { name: "Test installation on isolated copies" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Install reviewed replacement" })).not.toBeInTheDocument();
  });

  it("requires explicit ownership confirmation and defaults selected files to preserve", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "get_local_library_snapshot") return local;
      if (command === "list_ownership_manifests" || command === "list_bulk_preparation") return [];
      throw new Error("unexpected command");
    });
    render(<UpdateReviewPanel item={item} />);
    fireEvent.click(screen.getByRole("button", { name: "Load local update review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Select files from this library item" }));
    expect(screen.getByLabelText("File ownership role")).toHaveValue("preserve");
    expect(screen.getByRole("button", { name: "Save file ownership" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("I reviewed these ownership assignments"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save file ownership" })).toBeEnabled());
  });
});
