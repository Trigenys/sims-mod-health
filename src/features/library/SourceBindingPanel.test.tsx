import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { SourceBindingPanel } from "./SourceBindingPanel";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const file = {
  installationId: 1, fileId: 2, relativePath: "example.package",
  sha256: "a".repeat(64), sourceUrl: null
};

describe("SourceBindingPanel", () => {
  beforeEach(() => { vi.mocked(invoke).mockReset(); });

  it("saves a creator link using the selected content fingerprint", async () => {
    vi.mocked(invoke).mockResolvedValue(undefined);
    render(<SourceBindingPanel files={[file]} />);
    fireEvent.change(screen.getByLabelText("Source link"), { target: { value: "https://example.com/mod" } });
    fireEvent.click(screen.getByRole("button", { name: "Save source" }));
    await screen.findByText("Source saved on this computer");
    expect(invoke).toHaveBeenCalledWith("set_library_source_binding", {
      request: { installationId: 1, fileId: 2, sha256: file.sha256, sourceUrl: "https://example.com/mod" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Forget source" }));
    await screen.findByText("Source removed");
    expect(invoke).toHaveBeenLastCalledWith("set_library_source_binding", {
      request: { installationId: 1, fileId: 2, sha256: file.sha256, sourceUrl: null }
    });
  });

  it("does not report success when the scan identity has changed", async () => {
    vi.mocked(invoke).mockImplementation(async () => { throw new Error("source_binding_stale"); });
    render(<SourceBindingPanel files={[file]} />);
    fireEvent.change(screen.getByLabelText("Source link"), { target: { value: "https://example.com/mod" } });
    fireEvent.click(screen.getByRole("button", { name: "Save source" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("This file has changed."));
    expect(screen.queryByText("Source saved on this computer")).not.toBeInTheDocument();
  });

  it("shows one editor for identical content, retaining all paths", () => {
    render(<SourceBindingPanel files={[file, { ...file, fileId: 3, relativePath: "copy.package" }]} />);
    expect(screen.getAllByLabelText("Source link")).toHaveLength(1);
    expect(screen.getByText("example.package")).toBeVisible();
    expect(screen.getByText("copy.package")).toBeVisible();
  });
});
