import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Onboarding, initialGuideStep, markOnboardingSeen, onboardingSeen } from "./Onboarding";
import { overviewVisualFixture } from "../overview/overview.visual";
import type { OverviewGateway } from "../overview/overview.gateway";

beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
describe("Onboarding", () => {
  it("does not reopen the guide after an upgrade when saved paths are valid", () => {
    expect(initialGuideStep({seen: false, configured: true, needsRepair: false})).toBeNull();
    expect(initialGuideStep({seen: true, configured: false, needsRepair: false})).toBeNull();
    expect(initialGuideStep({seen: true, configured: false, needsRepair: true})).toBe(2);
    expect(initialGuideStep({seen: false, configured: false, needsRepair: false})).toBe(1);
  });
  it("reuses a completed inventory and routes directly to updates", async () => {
    const gateway: OverviewGateway = { load: vi.fn().mockResolvedValue({...overviewVisualFixture, hasInstallation: true, gameVersion: "1.128.90.1030", scan: {...overviewVisualFixture.scan, status: "completed"}}), scanCurrent: vi.fn(), scanSelected: vi.fn(), subscribeProgress: vi.fn() };
    const finish = vi.fn();
    render(<Onboarding gateway={gateway} onClose={vi.fn()} onFinish={finish} />);
    fireEvent.click(screen.getByRole("button", {name:"Get started"}));
    await screen.findByRole("heading", {name:"Your library is ready to review"});
    fireEvent.click(screen.getByRole("button", {name:"Continue guide"}));
    fireEvent.click(screen.getByRole("button", {name:"Prepare updates"}));
    expect(finish).toHaveBeenCalledWith("Updates");
    expect(gateway.scanCurrent).not.toHaveBeenCalled();
  });
  it("supports skipping and persisting the guide preference", async () => {
    const close = vi.fn(() => markOnboardingSeen());
    render(<Onboarding onClose={close} onFinish={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", {name:"Skip for now"}));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(onboardingSeen()).toBe(true);
  });
});
