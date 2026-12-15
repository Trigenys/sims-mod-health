import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickStartDashboard } from "./QuickStartDashboard";
import { overviewPartialVisualFixture, overviewVisualFixture } from "./overview.visual";

beforeEach(() => localStorage.clear());
describe("QuickStartDashboard", () => {
  it("uses indexed files and leaves unknown updates unmeasured", () => {
    const setup = vi.fn();
    render(<QuickStartDashboard data={overviewPartialVisualFixture} gameVersion={null} attention={153} scanning={false} onSetup={setup} onScan={vi.fn()} onLibrary={vi.fn()} onHealth={vi.fn()} />);
    expect(screen.getByRole("button", {name:/Indexed files/})).toHaveTextContent(/2[\s,]?407/);
    expect(screen.getByRole("button", {name:/Updates Not checked/})).toBeVisible();
    const steps = screen.getByLabelText("First steps");
    expect(within(steps).getByRole("button", {name:/Detect The Sims 4/})).toHaveAttribute("aria-current","step");
    fireEvent.click(screen.getByRole("button", {name:"Review game folders"}));
    expect(setup).toHaveBeenCalledOnce();
  });
  it("persists opened destinations without claiming the updates were installed", () => {
    const health = vi.fn();
    const props = {data:overviewVisualFixture, gameVersion:"1.128.90.1030", attention:28, scanning:false, onSetup:vi.fn(), onScan:vi.fn(), onLibrary:vi.fn(), onHealth:health};
    const first = render(<QuickStartDashboard {...props} />);
    fireEvent.click(within(screen.getByLabelText("First steps")).getByRole("button", {name:/Open update preparation/}));
    expect(health).toHaveBeenCalledWith("updates");
    first.unmount();
    render(<QuickStartDashboard {...props} />);
    expect(within(screen.getByLabelText("First steps")).getByRole("button", {name:/Open update preparation Opened/})).toBeVisible();
  });
});
