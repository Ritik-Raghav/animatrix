import { stubLocalVoice } from "./qa-stubs/local-voice";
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
  styleframes: "recommended",
  scenes: "recommended",
  sound: "recommended",
  render: "recommended",
  publish: "recommended",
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
      [
        "pitches",
        "research",
        "hooks",
        "beats",
        "script",
        "styleframes",
        "scenes",
        "sound",
        "render",
        "publish",
      ].map((s) => [s, state.stages[s] ?? []]),
    );

  await page.route("**/api/v1/workspaces/current/cli", (route) =>
    json(route, {
      providers: [
        { provider: "claudeCode", ready: true, detail: "Signed in" },
        { provider: "codex", ready: true, detail: "Signed in" },
        { provider: "antigravity", ready: false, detail: "Run agy login to sign in." },
      ],
    }),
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
                styleframes: "weak",
                scenes: "weak",
                sound: "weak",
                render: "weak",
              },
            },
          ],
        },
      ],
    }),
  );
  await page.route("**/api/v1/workspaces/current/local/setup", (route) =>
    json(route, {
      hardware: { source: "none", gpu: null, ramMb: 16384, freeDiskMb: null },
      ollama: { reachable: false, baseUrl: "http://localhost:11434" },
      catalogueChecked: NOW,
      models: [],
      capabilities: [],
      checks: [],
    }),
  );
  await page.route("**/api/v1/workspaces/current/stage-models", (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as {
        stages: Record<string, { providerId: string; model: string }[]>;
      };
      for (const [stage, links] of Object.entries(body.stages)) {
        state.stages[stage] = links.map((l) => ({
          ...l,
          provider: String(state.providers.find((p) => p.id === l.providerId)?.provider),
        }));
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

  // With nothing connected the page opens on Connections.
  await expect(page.getByRole("tab", { name: /Connections/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "API keys" })).toBeVisible();
  await page.getByRole("button", { name: "Add an API key for Claude" }).click();
  const dialog = page.getByRole("dialog", { name: "Add an API key" });
  await dialog.getByLabel("Claude API key").fill("sk-ant-api03-e2e-1234");
  await dialog.getByRole("button", { name: "Save and test" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Claude connected")).toBeVisible();
  // The key is never shown again, only its last four characters.
  await expect(page.getByText("Key ending 1234").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("sk-ant-api03-e2e-1234")).toHaveCount(0);

  const steps = page.getByRole("tab", { name: /Step models/ });
  await expect(steps).toContainText("0 of 10 set");
  await steps.click();
  await expect(page.getByText("No step has a model yet.")).toBeVisible();
  await page.getByRole("button", { name: "Use Claude Opus 5.5 for empty steps" }).click();
  await expect(steps).toContainText("All 10 set");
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

  const second = table.getByRole("combobox", { name: "Second fallback for Pitches" });
  await expect(second.getByRole("option", { name: "Claude Sonnet 5.5" })).toBeDisabled();
  await expect(second.getByRole("option", { name: "Claude Opus 5.5" })).toBeDisabled();
  await second.selectOption({ label: "Claude Haiku 5.5" });
  await expect(second.locator("option:checked")).toHaveText("Claude Haiku 5.5");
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
  await page.getByRole("button", { name: "Add an API key for Claude" }).click();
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
  await expect(page.getByText("Key ending 5678").filter({ visible: true })).toBeVisible();
  expect(state.providers).toHaveLength(1);
});

test("F04-T14: shows what's installed locally and how to start what isn't", async ({ page }) => {
  await stubApi(page, fresh());
  await page.goto("/providers");
  await page.getByRole("tab", { name: /This computer/ }).click();
  await expect(page).toHaveURL(/tab=computer/);
  const local = page.getByRole("region", { name: "Installed models" });
  await expect(local.getByText("Running, version 0.4.2, 1 model installed")).toBeVisible();
  await expect(local.getByText("google/gemma-4-12b")).toBeVisible();
  await expect(local.getByText("12B parameters, Q4_K_M, 7.1 GB")).toBeVisible();
  const installed = local.getByRole("table", { name: "Installed models on LM Studio" });
  await expect(installed.getByRole("rowheader", { name: /google\/gemma/ })).toBeVisible();
  await expect(
    installed.getByText(/Good for pitches, hook lab and publishing kit/).filter({ visible: true }),
  ).toBeVisible();
  await expect(local.getByText(/run ollama serve in a terminal/)).toBeVisible();
  await expect(local.getByRole("link", { name: /Get Ollama/ })).toHaveAttribute(
    "href",
    "https://ollama.com/download",
  );
});

const localPath = "**/api/v1/workspaces/current/local";
const granite = "granite4.2:3b";
const gemma = "google/gemma-4-12b";

async function localSetup(page: Page, freeDiskMb = 16000) {
  await stubApi(page, fresh());
  let localJobId = "";
  let manual = false;
  let state: "idle" | "running" | "cancelled" | "succeeded" = "idle";
  let download = false;
  const hardware = () => ({
    source: manual ? "manual" : "none",
    gpu: manual ? { name: "Graphics card", vendor: "manual", vramMb: 8192, unified: false } : null,
    ramMb: 16384,
    freeDiskMb,
  });
  const progress = () => ({
    provider: download ? "ollama" : "lmstudio",
    model: download ? granite : gemma,
    phase: download ? "downloading" : "checking",
    status: "Testing format",
    completed: 1e9,
    total: 2e9,
  });
  const job = () => ({
    id: localJobId,
    kind: download ? "pull_model" : "check_model",
    state,
    createdAt: NOW,
    startedAt: NOW,
    finishedAt: NOW,
    error: null,
    result: progress(),
  });
  await page.route("**/api/v1/workspaces/current/hardware", (route) => {
    expect(route.request().postDataJSON()).toEqual({ vramGb: 8, unified: false });
    manual = true;
    return route.fulfill({ json: hardware() });
  });
  await page.route(localPath, (route) =>
    route.fulfill({
      json: {
        runtimes: [
          {
            provider: "ollama",
            reachable: true,
            baseUrl: "http://localhost:11434",
            models: download && state === "succeeded" ? [{ id: granite, tiers: RECOMMENDED }] : [],
          },
          {
            provider: "lmstudio",
            reachable: true,
            baseUrl: "http://localhost:1234",
            models: [{ id: gemma, tiers: RECOMMENDED }],
          },
        ],
      },
    }),
  );
  await page.route(localPath + "/setup", (route) => {
    const running = state === "running";
    const capability = {
      provider: progress().provider,
      model: progress().model,
      jsonPasses: 3,
      jsonTries: 3,
      contextOk: true,
      tokensPerSec: 24,
      verdict: "ok",
      checkedAt: NOW,
    };
    const installed = download && state === "succeeded";
    return route.fulfill({
      json: {
        hardware: hardware(),
        ollama: { reachable: true, baseUrl: "http://localhost:11434" },
        catalogueChecked: NOW,
        models: [
          {
            id: granite,
            label: "Granite 4.2",
            paramsB: 3,
            downloadGb: 2,
            contextK: 128,
            licence: "Apache 2.0",
            libraryUrl: "https://ollama.com/library/granite4.2",
            notes: "",
            needGb: 4,
            fit: manual ? "well" : "slow",
            tiers: RECOMMENDED,
            installed,
            capability: installed ? capability : null,
            job: running && download ? { ...job(), progress: progress() } : null,
          },
        ],
        capabilities: state === "succeeded" ? [capability] : [],
        checks:
          running && !download
            ? [{ id: localJobId, provider: "lmstudio", progress: progress() }]
            : [],
      },
    });
  });
  await page.route(localPath + "/{downloads,checks}", (route) => {
    download = route.request().url().endsWith("downloads");
    expect(route.request().postDataJSON()).toEqual(
      download ? { model: granite } : { model: gemma, provider: "lmstudio" },
    );
    localJobId = crypto.randomUUID();
    state = "running";
    return route.fulfill({ status: 202, json: { jobId: localJobId } });
  });
  await page.route("**/api/v1/jobs/*", (route) => route.fulfill({ json: job() }));
  await page.route("**/api/v1/jobs/*/cancel", (route) => {
    state = "cancelled";
    return route.fulfill({ json: job() });
  });
  await page.goto("/providers?tab=computer");
  return () => {
    state = "succeeded";
  };
}

test("F04-T17: manual graphics memory updates fit and low disk space blocks downloads", async ({
  page,
}) => {
  await localSetup(page, 1800);
  await expect(page.getByRole("heading", { name: "Runs slowly here" })).toBeVisible();
  await page.getByLabel("Graphics memory").selectOption("8");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Runs well here" })).toBeVisible();
  await expect(page.getByText("Needs 3 GB free")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download" })).toBeDisabled();
});

test("F04-T18: download progress, cancellation and refreshed installed models", async ({
  page,
}) => {
  const finish = await localSetup(page);
  const button = page.getByRole("button", { name: "Download" });
  await button.click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText(granite + " download cancelled")).toBeVisible();
  await button.click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  finish();
  await expect(page.getByText(granite + " downloaded and checked")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Run again " + granite + " on Ollama" }),
  ).toBeVisible();
});

test("F04-T09: check an installed LM Studio model with the keyboard and see its speed", async ({
  page,
}) => {
  const finish = await localSetup(page);
  await page.getByRole("button", { name: "Check " + gemma + " on LM Studio" }).press("Enter");
  await expect(page.getByText("Testing format")).toBeVisible();
  finish();
  await expect(page.getByText(gemma + " checked")).toBeVisible();
  await expect(page.getByText(/followed the format 3 of 3 times/)).toBeVisible();
  await expect(page.getByText(/About 18 words a second/)).toBeVisible();
});

test("F04-T09: reports a check that fails before the first poll", async ({ page }) => {
  await localSetup(page);
  const jobId = crypto.randomUUID();
  await page.route(localPath + "/checks", (route) =>
    route.fulfill({ status: 202, json: { jobId } }),
  );
  await page.route("**/api/v1/jobs/" + jobId, (route) =>
    route.fulfill({
      json: {
        id: jobId,
        kind: "check_model",
        state: "failed",
        createdAt: NOW,
        startedAt: NOW,
        finishedAt: NOW,
        result: { model: gemma, provider: "lmstudio", phase: "checking" },
        error: { code: "unavailable", message: "LM Studio stopped responding." },
      },
    }),
  );
  await page.getByRole("button", { name: "Check " + gemma + " on LM Studio" }).click();
  await expect(page.getByText(gemma + " check failed")).toBeVisible();
  await expect(page.getByText("LM Studio stopped responding.")).toBeVisible();
});

test("F04-T17: compare model sizes and expand details with the keyboard", async ({ page }) => {
  await localSetup(page);
  const table = page.getByRole("table", { name: "Recommended models" });
  const row = table.getByRole("row", { name: /Granite 4.2/ });
  await expect(row.getByRole("cell", { name: "2 GB" })).toBeVisible();
  await expect(row.getByRole("cell", { name: "4 GB" })).toBeVisible();
  const toggle = row.getByRole("button", { name: "Granite 4.2", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.press("Enter");
  await expect(table.getByText(granite, { exact: true })).toBeVisible();
  await expect(table.getByRole("link", { name: /Apache 2.0/ })).toBeVisible();
  await toggle.press("Space");
  await expect(table.getByText(granite, { exact: true })).toBeHidden();
  expect(await table.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const action = row.getByRole("button", { name: "Download Granite 4.2" });
  const rightGap = await action.evaluate((button) => {
    const table = button.closest("table")!;
    return table.getBoundingClientRect().right - button.getBoundingClientRect().right;
  });
  expect(rightGap).toBeLessThanOrEqual(16);
});

test("F04-T21: connect signed-in accounts without keys and choose a model per step", async ({
  page,
}) => {
  const state = fresh();
  await stubApi(page, state);
  await page.goto("/providers");
  const accounts = page.getByRole("table", { name: "Connections" });
  await expect(
    accounts.getByText("Run agy login to sign in.").filter({ visible: true }),
  ).toBeVisible();
  for (const [name, model] of [
    ["Claude Code", "Claude Sonnet"],
    ["Codex", "Codex default"],
  ] as const) {
    await page.getByRole("tab", { name: /Connections/ }).click();
    await accounts.getByRole("button", { name: "Connect " + name }).click();
    await expect(
      accounts
        .getByRole("row", { name: new RegExp(name) })
        .getByText(/^Connected in/)
        .filter({ visible: true }),
    ).toBeVisible();
    await page.getByRole("tab", { name: /Step models/ }).click();
    const select = page.getByRole("combobox", { name: "Pitches model", exact: true });
    await select.selectOption({ label: model });
    await expect(select).toHaveValue(
      new RegExp(model === "Claude Sonnet" ? "sonnet$" : "default$"),
    );
  }
  const choice = (name: string) => page.getByRole("combobox", { name, exact: true });
  for (const [name, label] of [
    ["Script model", "Claude Sonnet"],
    ["Style frames model", "Codex default"],
    ["Animation model", "Claude Sonnet"],
    ["Animation fallback", "Codex default"],
    ["Sound model", "Codex default"],
    ["Render and QC model", "Claude Sonnet"],
  ] as const) {
    await choice(name).selectOption({ label });
    await expect(choice(name)).toBeEnabled();
    await expect(choice(name).locator("option:checked")).toHaveText(label);
  }
  await page.reload();
  await expect(choice("Animation fallback")).toHaveValue(/default$/);
  await expect(choice("Style frames model")).toHaveValue(/default$/);
  await choice("Style frames model").selectOption("");
  await expect(choice("Style frames model").locator("option:checked")).toHaveText(
    "Use Script settings",
  );
  expect(state.providers.map((row) => row.keyHint)).toEqual([null, null]);
});

/** A short silent 48 kHz WAV, so the preview can play in the browser. */
function silentWav(seconds = 0.5): Buffer {
  const data = Buffer.alloc(Math.round(48_000 * seconds) * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(48_000, 24);
  header.writeUInt32LE(96_000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test("F05-T06: preview a voice and set it as the workspace default", async ({ page }) => {
  await stubApi(page, fresh());
  const PROVIDER = "0190cccc-0000-7000-8000-000000000001";
  const PREVIEW = "0190cccc-0000-7000-8000-0000000000aa";
  const JOB = "0190cccc-0000-7000-8000-0000000000bb";
  const providers: Record<string, unknown>[] = [];
  let voice: Record<string, unknown> | null = null;
  let previewBody: Record<string, unknown> | null = null;
  let audioServed = false;
  const setup = () => ({ voice, pronunciations: [], profile: null });

  await page.route("**/api/v1/workspaces/current/voice/providers", (route) => {
    if (route.request().method() === "POST") {
      providers.push({
        id: PROVIDER,
        provider: "qwenLocal",
        label: "Qwen3-TTS",
        keyHint: null,
        baseUrl: null,
        status: "untested",
        statusDetail: null,
        lastTestedAt: null,
        createdAt: NOW,
      });
      return route.fulfill({ status: 201, json: providers[0] });
    }
    return route.fulfill({ json: { providers } });
  });
  await page.route(`**/voice/providers/${PROVIDER}/test`, (route) => {
    Object.assign(providers[0]!, {
      status: "connected",
      statusDetail: "Connected in 15 ms, 2 voices.",
      lastTestedAt: NOW,
    });
    return route.fulfill({
      json: { status: "connected", latencyMs: 15, voices: 2, testedAt: NOW },
    });
  });
  await page.route(`**/voice/providers/${PROVIDER}/voices`, (route) =>
    route.fulfill({
      json: {
        voices: [
          { id: "aiden", name: "Aiden", description: "Sunny American male voice.", category: null },
          { id: "ryan", name: "Ryan", description: "Dynamic male voice.", category: null },
        ],
      },
    }),
  );
  await page.route("**/api/v1/workspaces/current/voice", (route) =>
    route.fulfill({ json: setup() }),
  );
  await page.route("**/api/v1/workspaces/current/voice/default", (route) => {
    voice = { ...(route.request().postDataJSON() as object), provider: "qwenLocal" };
    return route.fulfill({ json: setup() });
  });
  await page.route("**/api/v1/workspaces/current/voice/previews", (route) => {
    previewBody = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({ status: 202, json: { jobId: JOB } });
  });
  await page.route(`**/api/v1/jobs/${JOB}`, (route) =>
    route.fulfill({
      json: {
        id: JOB,
        kind: "voice_preview",
        state: "succeeded",
        createdAt: NOW,
        startedAt: NOW,
        finishedAt: NOW,
        error: null,
        result: { previewId: PREVIEW, durationSec: 0.5, voiceId: "ryan", voiceName: "Ryan" },
      },
    }),
  );
  await page.route(`**/api/v1/voice/previews/${PREVIEW}`, (route) => {
    audioServed = true;
    return route.fulfill({ contentType: "audio/wav", body: silentWav() });
  });

  await stubLocalVoice(page, "ready");
  await page.goto("/providers?tab=voice");
  const tab = page.getByRole("tab", { name: /Voice/ });
  await expect(tab).toContainText("Not connected");
  await page.getByRole("button", { name: "Connect Qwen3-TTS" }).click();
  await expect(page.getByText("Qwen3-TTS connected")).toBeVisible();
  await expect(tab).toContainText("No voice chosen");

  const voices = page.getByRole("table", { name: "Qwen3-TTS voices" });
  await page.getByLabel("Base style").fill("steady, full speaking voice");
  await voices.getByRole("button", { name: "Preview Ryan" }).click();
  await expect.poll(() => audioServed, { timeout: 5_000 }).toBe(true);
  expect(previewBody).toMatchObject({
    providerId: PROVIDER,
    voiceId: "ryan",
    settings: { speed: 1, style: "steady, full speaking voice", seed: 1234 },
  });

  await voices.getByRole("button", { name: /^Ryan/ }).click();
  await expect(voices.getByRole("button", { name: /^Ryan/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Save as default voice" }).click();
  await expect(page.getByText("Ryan is the default voice")).toBeVisible();
  await expect(tab).toContainText("Ryan");
  expect(voice).toMatchObject({ providerId: PROVIDER, voiceId: "ryan", voiceName: "Ryan" });
  await expect(voices.getByRole("button", { name: /^Ryan/ }).getByText("Default")).toBeVisible();
});

test("Delete a downloaded Ollama model; the steps that use it are named first", async ({
  page,
}) => {
  const ollamaId = "0190aaaa-0000-7000-8000-000000000009";
  const state = fresh();
  state.providers.push({ id: ollamaId, provider: "ollama", label: "Ollama", keyHint: null, baseUrl: null, status: "connected", statusDetail: null, lastTestedAt: NOW, createdAt: NOW }); // prettier-ignore
  state.stages = {
    script: [{ providerId: ollamaId, provider: "ollama", model: granite }],
    pitches: [
      { providerId: ollamaId, provider: "ollama", model: granite },
      { providerId: ollamaId, provider: "ollama", model: "gpt-oss:20b" },
    ],
  };
  await stubApi(page, state);
  let installed = [granite];
  let deleted = "";
  await page.route(localPath, (route) =>
    route.fulfill({
      json: {
        runtimes: [
          { provider: "ollama", reachable: true, baseUrl: "http://localhost:11434", models: installed.map((id) => ({ id, tiers: RECOMMENDED, sizeBytes: 2.2e9 })) }, // prettier-ignore
          { provider: "lmstudio", reachable: false, baseUrl: "http://localhost:1234", models: [] },
        ],
      },
    }),
  );
  await page.route(localPath + "/setup", (route) =>
    route.fulfill({
      json: {
        hardware: { source: "none", gpu: null, ramMb: 16384, freeDiskMb: 16000 },
        ollama: { reachable: true, baseUrl: "http://localhost:11434" },
        catalogueChecked: NOW,
        models: [],
        capabilities: [],
        checks: [],
      },
    }),
  );
  await page.route(localPath + "/models?*", (route) => {
    deleted = route.request().url();
    installed = [];
    return route.fulfill({ json: { freedBytes: 2.2e9, released: ["script", "pitches"] } });
  });
  await page.goto("/providers?tab=computer");

  await page.getByRole("button", { name: `More for ${granite}` }).click();
  await page.getByRole("menuitem", { name: "Delete from this computer" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(`Delete ${granite}?`);
  await expect(dialog).toContainText("freeing about 2.2 GB");
  await expect(dialog).toContainText("Script is left without a model");
  await expect(dialog).toContainText("Pitches moves to its next fallback");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText(`${granite} deleted`)).toBeVisible();
  await expect(page.getByText("Freed 2.2 GB on this computer. Removed from Script, Pitches.")).toBeVisible(); // prettier-ignore
  expect(deleted).toContain(`model=${encodeURIComponent(granite)}`);
  expect(deleted).toContain("release=1");
  await expect(page.getByRole("button", { name: `More for ${granite}` })).toHaveCount(0);
});
