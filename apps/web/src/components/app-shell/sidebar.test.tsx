import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithApp } from "@/test/render";
import { Sidebar } from "./sidebar";

describe("Sidebar", () => {
  it("shows the Animatrix logo with an accessible name", async () => {
    renderWithApp(<Sidebar collapsed={false} onToggle={() => undefined} />);
    expect(await screen.findByRole("link", { name: "Animatrix home" })).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "Animatrix" }).length).toBeGreaterThan(0);
  });

  it("shows no channel or workspace name (removed at the user's request, 2026-12-15)", async () => {
    const { container } = renderWithApp(<Sidebar collapsed={false} onToggle={() => undefined} />);
    await screen.findByRole("link", { name: "Animatrix home" });
    expect(container.textContent).not.toMatch(/numb neuron|youtube channel/i);
  });
});
