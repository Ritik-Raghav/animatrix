import { expect, test } from "@playwright/test";

const PATH = "**/api/v1/workspaces/current/channel";
const PROFILE = {
  audience: "",
  houseRules: [] as string[],
  subscribeLine: "",
  spellingVariant: "british",
  wordsPerMinute: 152,
};

test("F02-T08: the channel profile saves, discards and explains a bad length", async ({ page }) => {
  let profile: Record<string, unknown> = PROFILE;
  const saves: unknown[] = [];
  await page.route(PATH, (r) => {
    if (r.request().method() === "PUT") {
      const body = r.request().postDataJSON() as Record<string, unknown>;
      saves.push(body);
      profile = Object.fromEntries(
        Object.entries({ ...profile, ...body }).filter(([, v]) => v !== null),
      );
    }
    return r.fulfill({ json: profile });
  });
  await page.goto("/settings");
  const save = page.getByRole("button", { name: "Save channel" });
  const audience = page.getByLabel("Audience");
  await expect(audience).toHaveValue("");
  await expect(save).toBeHidden();
  await audience.fill("New cooks");
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(audience).toHaveValue("");

  await audience.fill("New cooks");
  await page.getByLabel("House rules").fill("Name no brands.\n\nSay weights in grams.");
  await page.getByLabel("Shortest, in minutes").fill("9");
  await page.getByLabel("Longest, in minutes").fill("4");
  await save.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "The longest length must be at least the shortest.",
  );
  expect(saves).toHaveLength(0);
  await page.getByLabel("Shortest, in minutes").fill("10");
  await page.getByLabel("Longest, in minutes").fill("14");
  await save.click();
  await expect(page.getByText("Channel saved")).toBeVisible();
  await expect(save).toBeHidden();
  expect(saves).toEqual([
    {
      audience: "New cooks",
      houseRules: ["Name no brands.", "Say weights in grams."],
      subscribeLine: "",
      spellingVariant: "british",
      wordsPerMinute: 152,
      minMinutes: null,
      maxMinutes: null,
    },
  ]);
});

test("F02-T08: a channel that doesn't load can be tried again", async ({ page }) => {
  let down = true;
  await page.route(PATH, (r) =>
    down
      ? r.fulfill({ status: 500, contentType: "application/problem+json", json: { title: "Error", status: 500 } }) // prettier-ignore
      : r.fulfill({ json: PROFILE }),
  );
  await page.goto("/settings");
  const section = page.getByRole("region", { name: "Channel" });
  await expect(section.getByRole("alert")).toBeVisible({ timeout: 15_000 });
  down = false;
  await section.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByLabel("Audience")).toBeVisible();
});
