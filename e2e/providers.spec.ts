import { expect, test, type Page, type Route } from "@playwright/test";

/*
 * The AI providers page against a stubbed API (the registry is the real one). The backend path,
 * from route to queue to worker, is covered by the API and worker integration tests; these
 * tests cover what the creator sees and does.
 */

const NOW = "2026-12-15T12:00:00.000Z";
const RECOMMENDED = {
  pitches: "recommended",
  research: "recommended",
  hooks: "recommended",
  beats: "recommended",
  script: "recommended",
  publish: "recommended",
  retention: "recommended",
};
const PITCH = {
  title: "Why the Night Sky Is Dark",
  hook: "If the universe goes on forever, why is the night black?",
  journey: ["Olbers' question", "Light takes time", "A universe with an age"],
  surprises: ["A dark sky shows the universe had a beginning"],
  reveal: "The darkness overhead says the universe isn't infinitely old.",
};

interface State {
  providers: Record<string, unknown>[];
  stages: Record<string, { providerId: string; provider: string; model: string }[]>;
  testOutcomes: ("connected" | "invalid")[];
  jobPolls: number;
}

async function stubApi(page: Page, state: State) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const emptyStages = () =>
    Object.fromEntries(
      ["pitches", "research", "hooks", "beats", "script", "publish", "retention"].map((s) => [
        s,
        state.stages[s] ?? [],
      ]),
    );

  await page.route("**/api/v1/workspaces/current/providers", (route) => {
    if (route.request().method() === "GET") return json(route, { providers: state.providers });
    const body = route.request().postDataJSON() as {
      provider: string;
      apiKey?: string;
      label?: string;
    };
    const row = {
      id: `0190aaaa-0000-7000-8000-00000000000${state.providers.length + 1}`,
      provider: body.provider,
      label: body.label ?? (body.provider === "anthropic" ? "Claude" : "Ollama"),
      keyHint: body.apiKey ? body.apiKey.slice(-4) : null,
      baseUrl: null,
      status: "untested",
      statusDetail: null,
      lastTestedAt: null,
      createdAt: NOW,
    };
    state.providers.push(row);
    return json(route, row, 201);
  });
  await page.route("**/api/v1/providers/*/test", (route) => {
    const outcome = state.testOutcomes.shift() ?? "connected";
    const row = state.providers.at(-1)!;
    Object.assign(row, {
      status: outcome,
      statusDetail:
        outcome === "connected"
          ? "Connected in 180 ms, 2 models available."
          : "The provider rejected this key.",
      lastTestedAt: NOW,
    });
    return json(
      route,
      outcome === "connected"
        ? {
            status: "connected",
            latencyMs: 180,
            testedAt: NOW,
            models: [
              { id: "claude-opus-5-5", label: "Claude Opus 5.5", tiers: RECOMMENDED },
              { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", tiers: RECOMMENDED },
            ],
          }
        : {
            status: "invalid",
            error: "The provider rejected this key.",
            models: [],
            testedAt: NOW,
          },
    );
  });
  await page.route("**/api/v1/providers/*", (route) => {
    const method = route.request().method();
    const row = state.providers.at(-1)!;
    if (method === "PATCH") {
      const body = route.request().postDataJSON() as { apiKey: string };
      Object.assign(row, { keyHint: body.apiKey.slice(-4), status: "untested" });
      return json(route, row);
    }
    return route.fallback();
  });
  await page.route("**/api/v1/workspaces/current/local", (route) =>
    json(route, {
      runtimes: [
        {
          provider: "ollama",
          baseUrl: "http://localhost:11434",
          reachable: false,
          models: [],
          error: "Ollama isn't running at http://localhost:11434.",
          hint: "Start Ollama: open the app, or run ollama serve in a terminal. Then check again.",
        },
        {
          provider: "lmstudio",
          baseUrl: "http://localhost:1234",
          reachable: true,
          version: "0.4.2",
          models: [
            {
              id: "google/gemma-4-12b",
              paramsB: 12,
              quantization: "Q4_K_M",
              sizeBytes: 7_100_000_000,
              tiers: {
                ...RECOMMENDED,
                pitches: "supported",
                hooks: "supported",
                publish: "supported",
                research: "weak",
                beats: "weak",
                script: "weak",
                retention: "weak",
              },
            },
          ],
        },
      ],
    }),
  );
  await page.route("**/api/v1/workspaces/current/stage-models", (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as {
        stages: Record<string, { providerId: string; model: string }[]>;
      };
      for (const [stage, links] of Object.entries(body.stages)) {
        state.stages[stage] = links.map((l) => ({ ...l, provider: "anthropic" }));
      }
    }
    return json(route, { stages: emptyStages() });
  });
  await page.route("**/api/v1/workspaces/current/sample-pitch", (route) =>
    json(route, { jobId: "0190bbbb-0000-7000-8000-000000000001" }, 202),
  );
  await page.route("**/api/v1/jobs/*", (route) => {
    state.jobPolls += 1;
    const done = state.jobPolls > 1;
    return json(route, {
      id: "0190bbbb-0000-7000-8000-000000000001",
      kind: "sample_pitch",
      state: done ? "succeeded" : "running",
      createdAt: NOW,
      startedAt: NOW,
      finishedAt: done ? NOW : null,
      error: null,
      result: done
        ? {
            pitches: [PITCH],
            provider: "anthropic",
            model: "claude-opus-5-5",
            requestedModel: "claude-opus-5-5",
            attempts: [],
            usage: { inputTokens: 1_000, outputTokens: 500 },
            costMicros: 14_000,
            durationMs: 3_400,
            repaired: false,
            promptVersion: "pitches@1",
            warnings: [],
          }
        : null,
    });
  });
}

const fresh = (): State => ({ providers: [], stages: {}, testOutcomes: [], jobPolls: 0 });

test("F04-T11: add a key, choose a model per step and draft a pitch", async ({ page }) => {
  const state = fresh();
  await stubApi(page, state);
  await page.goto("/providers");

  await expect(page.getByRole("heading", { name: "Use an API key" })).toBeVisible();
  await page.getByRole("button", { name: "Claude", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add an API key" });
  await dialog.getByLabel("Claude API key").fill("sk-ant-api03-e2e-1234");
  await dialog.getByRole("button", { name: "Save and test" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Claude connected")).toBeVisible();
  // The key is never shown again, only its last four characters.
  await expect(page.getByText("Key ending 1234")).toBeVisible();
  await expect(page.getByText("sk-ant-api03-e2e-1234")).toHaveCount(0);

  await page.getByRole("button", { name: "Use Claude Opus 5.5 for empty steps" }).click();
  const table = page.getByRole("table", { name: "Model for each step" });
  await expect(table.getByRole("combobox", { name: "Script model" })).toHaveValue(
    /claude-opus-5-5$/,
  );
  await expect(table.getByRole("row", { name: /Script/ }).getByText("Recommended")).toBeVisible();

  await table
    .getByRole("combobox", { name: "Pitches fallback" })
    .selectOption({ label: "Claude Sonnet 5.5" });
  await expect(table.getByRole("combobox", { name: "Pitches fallback" })).toHaveValue(
    /claude-sonnet-5-5$/,
  );

  await page.getByRole("button", { name: "Draft a pitch" }).click();
  await expect(page.getByText("Describe the topic first.")).toBeVisible();
  await page.getByRole("textbox", { name: "Topic" }).fill("Why is the night sky dark?");
  await page.getByRole("button", { name: "Draft a pitch" }).click();
  const pitch = page.getByRole("article");
  await expect(pitch.getByRole("heading", { name: PITCH.title })).toBeVisible({ timeout: 5_000 });
  await expect(pitch.getByText("$0.014")).toBeVisible();
  await expect(pitch.getByRole("listitem")).toHaveCount(4);
});

test("F04-T05: a rejected key stays in the dialog until a working one is pasted", async ({
  page,
}) => {
  const state = fresh();
  state.testOutcomes.push("invalid", "connected");
  await stubApi(page, state);
  await page.goto("/providers");
  await page.getByRole("button", { name: "Claude", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add an API key" });
  const key = dialog.getByLabel("Claude API key");
  await key.fill("sk-ant-wrong-0000");
  await key.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("The provider rejected this key.");
  await expect(key).toHaveValue("");
  await expect(key).toHaveAttribute("type", "password");
  await key.fill("sk-ant-right-5678");
  await dialog.getByRole("button", { name: "Save and test" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Key ending 5678")).toBeVisible();
  expect(state.providers).toHaveLength(1);
});

test("F04-T14: shows what's installed locally and how to start what isn't", async ({ page }) => {
  await stubApi(page, fresh());
  await page.goto("/providers");
  const local = page.getByRole("region", { name: "On this computer" });
  await expect(local.getByText("Running, version 0.4.2, 1 model installed")).toBeVisible();
  await expect(local.getByText("google/gemma-4-12b")).toBeVisible();
  await expect(local.getByText("12B parameters, Q4_K_M, 7.1 GB")).toBeVisible();
  await expect(local.getByText(/Good for pitches, hook lab and publishing kit/)).toBeVisible();
  await expect(local.getByText(/run ollama serve in a terminal/)).toBeVisible();
  await expect(local.getByRole("link", { name: /Get Ollama/ })).toHaveAttribute(
    "href",
    "https://ollama.com/download",
  );
});
