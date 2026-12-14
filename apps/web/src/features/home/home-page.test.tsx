import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Toaster } from "sonner";
import { describe, expect, it } from "vitest";
import { renderWithApp } from "@/test/render";
import { HomePage } from "./home-page";
import { SAMPLE_OVERVIEW } from "./sample-studio-service";

function renderHome() {
  return renderWithApp(
    <>
      <HomePage />
      <Toaster />
    </>,
  );
}

describe("Home", () => {
  it("asks for the next topic and lists what is waiting for the user", async () => {
    renderHome();
    expect(
      await screen.findByRole("heading", { level: 1, name: "What's the next video about?" }),
    ).toBeInTheDocument();
    const waiting = await screen.findByRole("region", { name: "Waiting for you" });
    expect(within(waiting).getAllByRole("listitem")).toHaveLength(
      SAMPLE_OVERVIEW.checkpoints.length,
    );
    expect(within(waiting).getByText("Approve the sound mix")).toBeInTheDocument();
  });

  it("says plainly that the projects are sample data", async () => {
    renderHome();
    expect(await screen.findByText("Sample data")).toBeInTheDocument();
  });

  it("shows every project in the reel with its pipeline position", async () => {
    renderHome();
    const reel = await screen.findByRole("region", { name: "In production" });
    expect(within(reel).getAllByRole("article")).toHaveLength(4);
    expect(within(reel).getByRole("img", { name: "Step 10 of 13: Sound" })).toBeInTheDocument();
  });

  it("explains an empty submit instead of failing silently", async () => {
    renderHome();
    await userEvent.click(await screen.findByRole("button", { name: "Draft pitches" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Describe the topic first.");
    expect(screen.getByLabelText("Video topic")).toHaveAttribute("aria-invalid", "true");
  });

  it("puts the next queued topic in the composer", async () => {
    renderHome();
    await userEvent.click(await screen.findByRole("button", { name: "Use as next topic" }));
    const field = screen.getByLabelText("Video topic");
    expect(field).toHaveValue(
      "The Sun Shouldn't Be Shining. By the rules of ordinary physics, the Sun shouldn't be shining.",
    );
    expect(field).toHaveFocus();
  });

  it("says an AI provider is needed rather than pretending to draft", async () => {
    renderHome();
    await userEvent.type(
      await screen.findByLabelText("Video topic"),
      "Why is the sky dark at night?",
    );
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() =>
      expect(screen.getByText("Connect an AI provider to start drafting")).toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Connect one" })).toBeInTheDocument();
  });

  it("switches the composer to script mode", async () => {
    renderHome();
    await userEvent.click(await screen.findByRole("radio", { name: "Script" }));
    expect(screen.getByLabelText("Video script")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Break into lines" })).toBeInTheDocument();
  });
});
