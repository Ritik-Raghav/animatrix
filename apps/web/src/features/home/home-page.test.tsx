import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithApp, mockFetchJson } from "@/test/render";
import { HomePage } from "./home-page";
import { SAMPLE_OVERVIEW, sampleStudioService } from "./sample-studio-service";

async function choose(user: ReturnType<typeof userEvent.setup>, menu: RegExp, name: RegExp) {
  (await screen.findByRole("button", { name: menu })).focus();
  await user.keyboard("{Enter}");
  await user.click(await screen.findByRole("menuitemradio", { name }));
}
const chooseFormat = (user: ReturnType<typeof userEvent.setup>, name: RegExp) =>
  choose(user, /^Format:/, name);

function renderHome() {
  return renderWithApp(
    <>
      <HomePage />
      <Toaster />
    </>,
  );
}

describe("Home", () => {
  afterEach(() => vi.restoreAllMocks());
  it("asks for the next topic and lists what is waiting for the user", async () => {
    renderHome();
    expect(
      await screen.findByRole("heading", { level: 1, name: "What's the next video about?" }),
    ).toBeInTheDocument();
    const waiting = await screen.findByRole("region", { name: "Waiting for you" });
    expect(within(waiting).getAllByRole("listitem")).toHaveLength(
      SAMPLE_OVERVIEW.checkpoints.length,
    );
    expect(within(waiting).getByText("Review the sound cues")).toBeInTheDocument();
  });

  it("says plainly that the projects are sample data", async () => {
    renderHome();
    expect(await screen.findByText("Sample data")).toBeInTheDocument();
  });

  it("shows every project in the reel with its pipeline position", async () => {
    renderHome();
    const reel = await screen.findByRole("region", { name: "In production" });
    const frames = within(reel).getAllByRole("article");
    expect(frames).toHaveLength(4);
    expect(frames[0]).toHaveTextContent("Waiting for you: SoundStep 10 of 12");
  });

  it("keeps Home to the composer and three short lists", async () => {
    renderHome();
    await screen.findByRole("region", { name: "Up next" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Waiting for you",
      "In production",
      "Up next",
    ]);
    const next = screen.getByRole("region", { name: "Up next" });
    expect(within(next).getAllByRole("listitem")).toHaveLength(3);
    expect(within(next).getByRole("link", { name: "Edit queue" })).toHaveAttribute(
      "href",
      "/queue",
    );
  });

  it("explains an empty submit instead of failing silently", async () => {
    renderHome();
    await userEvent.click(await screen.findByRole("button", { name: "Draft pitches" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Describe the topic first.");
    expect(screen.getByLabelText("Video topic")).toHaveAttribute("aria-invalid", "true");
  });

  it("puts the next queued topic in the composer", async () => {
    renderHome();
    const next = await screen.findByRole("region", { name: "Up next" });
    await userEvent.click(within(next).getAllByRole("button", { name: "Use topic" })[0]!);
    const field = screen.getByLabelText("Video topic");
    expect(field).toHaveValue(
      "The Sun Shouldn't Be Shining. By the rules of ordinary physics, the Sun shouldn't be shining.",
    );
    expect(field).toHaveFocus();
  });

  it("F08-T04: points to Pitches settings when no model is selected", async () => {
    mockFetchJson(409, {});
    renderHome();
    await userEvent.type(
      await screen.findByLabelText("Video topic"),
      "Why is the sky dark at night?",
    );
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() =>
      expect(screen.getByText("Choose a model for Pitches to start drafting")).toBeInTheDocument(),
    );
    expect(screen.getByRole("link", { name: "AI providers" })).toBeInTheDocument();
  });

  it("switches the composer to script mode", async () => {
    renderHome();
    await userEvent.click(await screen.findByRole("radio", { name: "Script" }));
    expect(screen.getByLabelText("Video script")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Break into lines" })).toBeInTheDocument();
  });
});

describe("Home sample interactions", () => {
  afterEach(() => vi.restoreAllMocks());

  it("F06-T06: replacing the current topic offers undo without losing the script", async () => {
    const user = userEvent.setup();
    renderHome();
    await user.type(await screen.findByLabelText("Video topic"), "Original question");
    await user.click(screen.getByRole("radio", { name: "Script" }));
    await user.type(screen.getByLabelText("Video script"), "A script");
    await user.click(screen.getAllByRole("button", { name: "Use topic" })[0]!);
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(screen.getByLabelText("Video topic")).toHaveValue("Original question");
    await user.click(screen.getByRole("radio", { name: "Script" }));
    expect(screen.getByLabelText("Video script")).toHaveValue("A script");
  });

  it("F28-T02: retries after a failed overview and handles an empty studio", async () => {
    vi.spyOn(sampleStudioService, "getOverview")
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({
        ...SAMPLE_OVERVIEW,
        projects: [],
        queue: [],
        checkpoints: [],
        activity: [],
      });
    renderHome();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Nothing needs your approval/)).toBeVisible();
    expect(screen.getByText(/Start a video above/)).toBeVisible();
    expect(screen.getByLabelText("Video topic")).toBeEnabled();
  });

  it("F28-T02: keeps the remaining review open and undoes each decision independently", async () => {
    const service = sampleStudioService;
    await service.update({ type: "approve", id: "c2" });
    const partial = await service.getOverview();
    expect(partial.projects.find((p) => p.id === "light-never-ages")?.status).toBe("waiting");
    await service.update({ type: "approve", id: "c1", choice: 1 });
    const complete = await service.update({ type: "approve", id: "c3" });
    expect(complete.checkpoints).toHaveLength(0);
    expect(complete.activity.slice(0, 3).map((a) => a.decisionId)).toEqual(["c3", "c1", "c2"]);
    expect(complete.projects.find((p) => p.id === "light-never-ages")?.status).toBe("ready");
    const undone = await service.update({ type: "undo", id: "c2" });
    expect(undone.checkpoints[0]?.projectTitle).toMatch(/How Far/);
    expect(undone.projects[0]?.step).toBe("render");
    await expect(service.update({ type: "approve", id: "c1", choice: 0 })).rejects.toThrow(
      "already closed",
    );
  });
});

it("F08-T06: sends the genre, tone and length chosen, and remembers them without the topic", async () => {
  const start = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.reject(new Error("Offline"))); // prettier-ignore
  try {
    const user = userEvent.setup();
    renderHome();
    const field = await screen.findByLabelText("Video topic");
    expect(field).toHaveAttribute("placeholder", "Why do we shake hands?");
    await choose(user, /^Genre:/, /^Technology/);
    await choose(user, /^Tone:/, /^Horror/);
    await chooseFormat(user, /^Brief, 1–2 min/);
    expect(field).toHaveAttribute("placeholder", "What happens when you send a message?");
    await user.type(field, "Why managed databases cost so much");
    await user.click(screen.getByRole("button", { name: "Draft pitches" }));
    const body: unknown = JSON.parse(start.mock.calls[0]![1]!.body as string);
    expect(body).toEqual({
      topic: "Why managed databases cost so much",
      format: "explainer",
      length: "brief",
      genre: "technology",
      tone: "horror",
      count: 3,
    });
    const kept = localStorage.getItem("animatrix:direction")!;
    expect(JSON.parse(kept)).toEqual({ format: "explainer", length: "brief", genre: "technology", tone: "horror" }); // prettier-ignore
  } finally {
    start.mockRestore();
    localStorage.clear();
  }
});

it("F28-T02: blocks repeat submissions and preserves the chosen format after failure", async () => {
  const pending = Promise.withResolvers<Response>();
  const start = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  try {
    const user = userEvent.setup();
    renderHome();
    await chooseFormat(user, /Short, under/);
    const field = screen.getByLabelText("Video topic");
    await user.type(field, "  A question  ");
    await user.keyboard("{Control>}{Enter}{Enter}{/Control}");
    const button = screen.getByRole("button", { name: "Draft pitches" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(
      "/api/v1/workspaces/current/sample-pitch",
      expect.objectContaining({
        body: JSON.stringify({
          topic: "A question",
          format: "short",
          length: "full",
          genre: "general",
          tone: "curious",
          count: 3,
        }),
      }),
    );
    pending.reject(new Error("Offline"));
    await waitFor(() => expect(button).toBeEnabled());
    expect(field).toHaveValue("  A question  ");
    expect(screen.getByRole("button", { name: /^Format:/ })).toHaveAccessibleName(
      "Format: Short, under 60 s",
    );
  } finally {
    start.mockRestore();
  }
});
