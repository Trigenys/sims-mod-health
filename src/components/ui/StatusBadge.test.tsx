import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "./StatusBadge";

describe("StatusBadge", () => {
  it("always exposes a text status and decorative icon instead of relying on color", () => {
    const { container } = render(<StatusBadge tone="warning">Potential conflict</StatusBadge>);

    expect(screen.getByText("Potential conflict")).toBeVisible();
    const symbol = container.querySelector(".status-badge__symbol");
    expect(symbol).not.toBeNull();
    expect(symbol).toHaveAttribute("aria-hidden", "true");
    expect(symbol?.querySelector("svg")).not.toBeNull();
  });
});
