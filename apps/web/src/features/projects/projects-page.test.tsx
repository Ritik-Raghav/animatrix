import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { renderWithApp } from "@/test/render";
import { studioService } from "../home/use-studio";
import { ProjectsPage } from "./projects-page";

afterEach(() => vi.restoreAllMocks());

it("F06-T07: combines title, status, step and month filters and resets empty results", async () => {
  const user = userEvent.setup();
  renderWithApp(<ProjectsPage />);
  await user.type(await screen.findByLabelText("Search projects"), "LIGHT");
  await user.selectOptions(screen.getByLabelText("Project status"), "waiting");
  await user.selectOptions(screen.getByLabelText("Pipeline step"), "publish");
  expect(screen.getByText("1 project")).toBeVisible();
  await user.selectOptions(screen.getByLabelText("Updated month"), "2026-11");
  await user.click(screen.getByText("Clear filters"));
  expect(screen.getByText("4 projects")).toBeVisible();
  await user.selectOptions(screen.getByLabelText("Sort projects"), "oldest");
  const list = screen.getByRole("list", { name: "Projects" });
  expect(within(list).getAllByRole("button")[0]).toHaveAccessibleName("The 38-Minute Tunnel");
});

it("F06-T07: opens the selected project's decisions with the keyboard", async () => {
  renderWithApp(<ProjectsPage />);
  const row = await screen.findByRole("button", { name: "Light Never Ages" });
  row.focus();
  await userEvent.keyboard("{Enter}");
  expect(screen.getByText("Approve the three Shorts scripts")).toBeVisible();
  await userEvent.keyboard("{Enter}");
  expect(screen.queryByText("Approve the three Shorts scripts")).toBeNull();
});

it("F06-T07: retries a failed load and offers the composer for an empty library", async () => {
  vi.spyOn(studioService, "getProjects")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ isSample: true, projects: [], checkpoints: [], total: 0, all: 0, months: [], steps: [] }); // prettier-ignore
  renderWithApp(<ProjectsPage />);
  await userEvent.click(await screen.findByText("Try again"));
  expect(await screen.findByRole("link", { name: "Start your first video" })).toHaveAttribute(
    "href",
    "/",
  );
});

it("F06-T07: asks the backend for one page at a time, filtered", async () => {
  const spy = vi.spyOn(studioService, "getProjects");
  const user = userEvent.setup();
  renderWithApp(<ProjectsPage />);
  await user.selectOptions(await screen.findByLabelText("Project status"), "waiting");
  expect(spy).toHaveBeenLastCalledWith(
    expect.objectContaining({ page: 1, pageSize: 20, status: "waiting", sort: "recent" }),
  );
});
