import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useHotkey } from "@/lib/use-hotkey";
import { renderWithApp } from "@/test/render";
import { CommandPalette } from "./command-palette";

function Harness() {
  const [open, setOpen] = useState(false);
  useHotkey("k", () => setOpen((o) => !o), { mod: true });
  return <CommandPalette open={open} onOpenChange={setOpen} />;
}

describe("CommandPalette", () => {
  it("opens with Ctrl+K and closes with Escape", async () => {
    renderWithApp(<Harness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("filters and navigates to a page", async () => {
    const { router } = renderWithApp(<Harness />);
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(await screen.findByPlaceholderText(/Type a command/), "settings");
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("switches the theme", async () => {
    renderWithApp(<Harness />);
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(await screen.findByPlaceholderText(/Type a command/), "paper theme");
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.documentElement).toHaveClass("light"));
  });

  it("ignores plain K while typing in a field", async () => {
    renderWithApp(
      <>
        <input aria-label="title" />
        <Harness />
      </>,
    );
    await userEvent.type(await screen.findByLabelText("title"), "kkk");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
