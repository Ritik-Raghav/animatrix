import { expect, test } from "@playwright/test";
import { frames } from "./qa-stubs/styleframes";
import { PROJECT_ID } from "./qa-stubs/project";

const path = "/projects/" + PROJECT_ID + "?step=styleframes";

test("F15-T01: still uses the exact first frame of the timed shot and reviews stay on their board", async ({
  page,
}) => {
  const { project, step, book } = await frames(page);
  await page.route("**/steps/styleframes/versions", (route) => {
    const body = route.request().postDataJSON() as { content: typeof book };
    expect(body.content.boards[0]?.comment).toBe("Zoom into the core");
    expect(body.content.boards[0]?.review).toBe("changes");
    expect(body.content.boards[1]).toEqual(book.boards[1]);
    Object.assign(step.current!, { content: body.content });
    step.version++;
    return route.fulfill({ json: project });
  });
  await page.goto(path);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const scene = page.locator("svg[data-board]").first();
  await expect(scene).toHaveAttribute("data-frame", "0");
  await expect(scene).toHaveAttribute("data-duration", "150");
  expect((await scene.boundingBox())!.height).toBeLessThanOrEqual(
    page.viewportSize()!.height * 0.54 + 1,
  );
  const art = await scene.innerHTML();
  await button("Animatic").click();
  await expect(page.locator("svg[data-board]")).toHaveCount(1);
  expect(await scene.innerHTML()).toEqual(art);
  await button("Frames").click();
  await page.getByLabel("Frame comment").fill("Zoom into the core");
  await button("Request changes").click();
  await expect(button("Revise 1 frame")).toBeEnabled();
  await button("Next frame").click();
  await expect(page.getByLabel("Frame comment")).toHaveValue("");
  await expect(button("Approved")).toBeDisabled();
});

test("F15-T02: inspect both model looks at full and phone size", async ({ page }) => {
  await frames(page);
  await page.goto(path);
  await page.getByRole("button", { name: "Model sheet" }).click();
  await page.getByRole("button", { name: "100%" }).click();
  const proofs = page.locator("svg[aria-label*=' at 100%']");
  await expect(proofs).toHaveCount(2);
  await expect(proofs.first()).toHaveCSS("width", "600px");
  await page.getByRole("button", { name: "15%" }).click();
  await page.getByRole("combobox", { name: "Model", exact: true }).selectOption("2");
  await expect(page.getByRole("img", { name: "Earth in flat at 15%" })).toHaveCSS("width", "90px");
});

test("F15-T03: muted animatic follows the audio clock through a seek and to the final frame", async ({
  page,
}) => {
  await frames(page);
  await page.goto(path);
  await page.getByRole("button", { name: "Animatic", exact: true }).click();
  await page.getByRole("button", { name: "Sound on" }).click();
  await expect(page.locator("audio")).toHaveJSProperty("muted", true);
  await page.getByRole("slider", { name: "Seek narration" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const scene = page.locator("svg[data-board]");
  await expect(scene).toHaveAttribute("data-board", "5");
  await expect(page.locator("audio")).toHaveJSProperty("duration", 30);
  await page.getByRole("slider").press("End");
  await expect(scene).toHaveAttribute("data-board", "7");
  await expect(page.getByText(/60 fps, 1800 frames/)).toBeVisible();
});

test("F15-T03: mixed look opens an iris only across a change of treatment", async ({ page }) => {
  await frames(page);
  await page.goto(path);
  await expect(page.getByLabel("Art direction")).toHaveValue("mixed");
  await page.getByRole("button", { name: "Animatic", exact: true }).click();
  const seek = page.getByRole("slider", { name: "Seek narration" });
  await seek.fill("7.85");
  const scene = page.locator("svg[data-board]");
  await expect(scene).toHaveAttribute("data-frame", "21");
  await expect(scene.locator("[data-treatment]")).toHaveCount(2);
  await expect(scene.locator("[data-treatment=flat]").locator("..")).toHaveCSS(
    "clip-path",
    /37.5%/,
  );
  await seek.fill("8.20");
  await expect(scene.locator("[data-treatment]")).toHaveCount(1);
  await seek.fill("10.10");
  await expect(scene.locator("[data-treatment]")).toHaveCount(1);
});
test("F15-T02: legacy Print sets retain their selected look", async ({ page }) => {
  const { book } = await frames(page);
  book.look = "print";
  for (const board of book.boards) Reflect.deleteProperty(board, "treatment");
  await page.goto(path);
  await expect(page.getByLabel("Art direction")).toHaveValue("print");
  await expect(
    page.locator("svg[data-board]").first().locator("[data-treatment=print]"),
  ).toHaveCount(1);
});
