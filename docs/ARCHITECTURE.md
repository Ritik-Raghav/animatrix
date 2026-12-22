# Animatrix: Architecture

> How Animatrix is built. For **what** it does (features, variations, tests) see [`FEATURES.md`](FEATURES.md). Feature IDs (`F13`) and test IDs (`F13-T02`) link the two documents.

---

## 1. Goals and constraints

| Goal                      | What it means for the design                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Premium product**       | Typed end to end, shared schemas, real-time UI, polished states, tests for every feature, observable in production         |
| **User stays in control** | Every AI output is a draft; checkpoints, locks and versions are first-class in the data model                              |
| **Bring your own model**  | One adapter interface per capability (LLM, TTS); an allowlisted registry; no provider-specific code outside its adapter    |
| **Long, heavy jobs**      | Generation, TTS, alignment and 4K renders take minutes to hours, so they run in queues with resumable, cancellable workers |
| **Runs on a laptop GPU**  | RTX 3050 (6 GB): one GPU job at a time behind a lock; full mode runs locally                                               |
| **Public portfolio**      | A demo mode that replays recorded runs, so the hosted version needs no GPU and no API keys                                 |
| **Reuse proven tools**    | The existing Python media tools (alignment, voice QC, mixing, audits) are wrapped, not rewritten                           |

---

## 2. System overview

```mermaid
flowchart LR
  subgraph Browser
    WEB["Web app<br/>React + TS + Vite"]
  end

  subgraph Node["Node.js services"]
    API["API<br/>Express + TS"]
    WORKER["Worker<br/>BullMQ consumers"]
  end

  subgraph Data
    PG[("PostgreSQL<br/>Prisma")]
    REDIS[("Redis<br/>queues, pub/sub, rate limits")]
    S3[("Object storage<br/>local S3 / S3 / R2")]
  end

  subgraph Media["Media and AI runtimes"]
    PY["Python pipeline tools<br/>align · voice QC · mix · audits"]
    REM["Renderer<br/>Remotion 4 + headless Chrome"]
    TTS["TTS service<br/>Qwen3-TTS (FastAPI, GPU)"]
  end

  subgraph Providers["External / local AI"]
    CLOUD["Claude · OpenAI · Gemini<br/>ElevenLabs · OpenAI TTS"]
    LOCAL["Ollama · LM Studio"]
  end

  WEB -- "REST (JSON)" --> API
  API -- "SSE (progress)" --> WEB
  WEB -- "pre-signed upload/download" --> S3
  API --> PG
  API -- "enqueue" --> REDIS
  REDIS -- "jobs" --> WORKER
  WORKER -- "progress events (pub/sub)" --> REDIS
  REDIS -- "subscribe" --> API
  WORKER --> PG
  WORKER --> S3
  WORKER -- "child process, JSON in/out" --> PY
  WORKER -- "child process" --> REM
  WORKER -- "HTTP" --> TTS
  WORKER -- "AI adapters" --> CLOUD
  WORKER -- "AI adapters" --> LOCAL
```

**Key idea:** the **API never does heavy work**. It validates, authorises, writes to the database and enqueues. **Workers** do everything slow and publish progress through Redis, which the API streams to the browser over SSE.

---

## 3. Tech stack

| Layer         | Choice                                                                                                                                                                            | Why                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo      | **Bun workspaces** + **Turborepo**                                                                                                                                                | Bun is fast and already familiar; Turborepo caches builds and tests per package. Node 24 is the runtime for the API, worker and renderer |
| Language      | **TypeScript** (strict) everywhere in JS land; Python 3 for media tools                                                                                                           | One type system across web, API and worker                                                                                               |
| Frontend      | **React 19 + Vite**, **TanStack Router**, **TanStack Query**, **Tailwind CSS v4 + shadcn/ui** (Radix), **Framer Motion**, **Zustand** (local UI state), **React Hook Form + Zod** | Type-safe routing and data fetching; accessible primitives; premium motion                                                               |
| Rich editing  | Structured line editor (React), **wavesurfer.js** (waveforms), **@remotion/player** (preview), **dnd-kit** (drag and drop), **cmdk** (command palette)                            | Best-in-class building blocks for each editor                                                                                            |
| Backend       | **Node + Express 5 + TypeScript**, **Zod** validation, **Prisma** ORM, **pino** logs, **helmet**, **express-rate-limit** (Redis store)                                            | The user's chosen stack; mature and well understood                                                                                      |
| Database      | **PostgreSQL 17**                                                                                                                                                                 | Relational integrity plus **JSONB** for scripts, timelines and QC reports; full-text search                                              |
| Queue         | **BullMQ** on **Redis 7**                                                                                                                                                         | Retries, backoff, priorities, rate limits, stalled-job recovery, flows (parent/child jobs)                                               |
| Storage       | **S3 API** (a local S3-compatible server, chosen in M5; S3 or Cloudflare R2 deployed)                                                                                             | Pre-signed uploads keep large files off the API                                                                                          |
| Rendering     | **Remotion 4** (existing `studio` code moved into `packages/renderer`)                                                                                                            | Frame-exact, React-based, GPU rendering with Vulkan                                                                                      |
| Media tools   | **Python** (faster-whisper, MMS alignment, ffmpeg, numpy) as CLI tools                                                                                                            | Already built and proven; called with a JSON contract                                                                                    |
| Auth          | Own implementation: **Argon2id**, DB sessions, **Arctic** for GitHub/Google OAuth                                                                                                 | Full control, no vendor lock-in, a good interview topic                                                                                  |
| Testing       | **Vitest**, **Supertest**, **Testcontainers** (Postgres, Redis, S3), **Playwright**, **MSW**, **pytest**                                                                          | Each level of the test plan has a tool                                                                                                   |
| Quality       | ESLint, Prettier, `tsc --noEmit`, Ruff (Python), Husky + lint-staged, Commitlint                                                                                                  | Consistent, reviewable code                                                                                                              |
| CI/CD         | **GitHub Actions**                                                                                                                                                                | Lint → typecheck → unit → integration → E2E → build images                                                                               |
| Observability | pino → stdout, **OpenTelemetry** traces, **Sentry**, **Bull Board**                                                                                                               | One request ID follows a job across every process                                                                                        |
| Containers    | **Docker Compose** (local), multi-stage Dockerfiles                                                                                                                               | One command to start everything                                                                                                          |

---

## 4. Repository layout

```
animatrix/
├── apps/
│   ├── web/                    React app (Vite)
│   │   └── src/
│   │       ├── routes/         TanStack Router file routes
│   │       ├── features/       one folder per feature (pitches/, script/, voice/, render/ …)
│   │       ├── components/     shared UI (shadcn/ui based)
│   │       ├── lib/            api client, sse client, query keys, formatters
│   │       └── styles/         Tailwind theme tokens
│   ├── api/                    Express API
│   │   └── src/
│   │       ├── modules/        one folder per domain: auth/, workspaces/, projects/, steps/,
│   │       │                   artefacts/, providers/, assets/, jobs/, usage/, demo/
│   │       │   └── <module>/   routes.ts · controller.ts · service.ts · repo.ts · schemas.ts · *.test.ts
│   │       ├── middleware/     auth, csrf, rate-limit, validate, error handler, request id
│   │       ├── sse/            progress stream hub
│   │       └── server.ts
│   └── worker/                 BullMQ workers
│       └── src/
│           ├── queues/         llm.ts · tts.ts · align.ts · render.ts · media.ts
│           ├── steps/          one handler per pipeline step (pitches, research, script, voice …)
│           ├── runners/        python.ts (child-process runner) · remotion.ts
│           └── gpu-lock.ts
├── packages/
│   ├── shared/                 Zod schemas + TS types used by web, api and worker
│   ├── db/                     Prisma schema, migrations, seed, typed client
│   ├── ai/                     LLM adapter interface, adapters, registry, prompts
│   ├── tts/                    TTS adapter interface, adapters, registry
│   ├── pipeline/               step state machine, linters (script, description), timeline utils
│   ├── renderer/               Remotion project: scene library, shared rigs, compositions
│   ├── ui/                     design tokens, shared React components (optional split from web)
│   └── config/                 shared tsconfig, eslint, prettier, vitest presets
├── services/
│   ├── pipeline-py/            Python media tools with a JSON CLI contract + pytest
│   └── voice-server/           Qwen3-TTS FastAPI service (ported from tts-studio), its pinned requirements and model downloader
├── infra/
│   ├── docker-compose.yml      postgres, redis, migrate, api, worker, web
│   ├── docker-compose.gpu.yml  overlay: the voice server and a GPU worker with the audio tools
│   └── docker/                 Dockerfiles
├── e2e/                        Playwright tests
├── docs/                       FEATURES.md, ARCHITECTURE.md, ADRs
└── .github/workflows/          CI
```

**Rule:** apps depend on packages; packages never depend on apps. `packages/shared` depends on nothing but Zod.

---

## 5. Domain model

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ Membership : has
  Workspace ||--o{ Membership : has
  Workspace ||--|| BrandKit : has
  Workspace ||--o{ ProviderCredential : stores
  Workspace ||--o{ StageModelSetting : configures
  Workspace ||--o{ Project : contains
  Workspace ||--o{ TopicQueueItem : queues
  Workspace ||--o{ Asset : owns
  Workspace ||--o{ Lesson : learns
  Project ||--o{ Step : "has 13"
  Step ||--o{ Artefact : produces
  Artefact ||--o{ ArtefactVersion : versions
  Step ||--o{ Job : runs
  Job ||--o{ UsageRecord : records
  ArtefactVersion ||--o{ Comment : has
  Asset ||--o{ AssetUsage : "used in"
```

### Main tables

| Table                | Key columns                                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`               | id, email (unique, citext), passwordHash?, emailVerifiedAt, deletedAt                                                                                                             |
| `Session`            | id (random 256-bit, stored hashed), userId, expiresAt, userAgent, ip                                                                                                              |
| `OAuthAccount`       | provider, providerUserId, userId                                                                                                                                                  |
| `Workspace`          | id, name, profile (JSONB: niche, audience, spelling variant, length range, wpm, house rules)                                                                                      |
| `Membership`         | userId, workspaceId, role (`owner` \| `editor` \| `viewer`)                                                                                                                       |
| `BrandKit`           | workspaceId, palette, fonts, logoAssetIds, preset, rules (JSONB)                                                                                                                  |
| `ProviderCredential` | id, workspaceId, kind (`llm` \| `tts`), provider, label, **ciphertext, iv, authTag, keyVersion**, baseUrl?, lastTestedAt, status                                                  |
| `StageModelSetting`  | workspaceId, stage, providerCredentialId, model, params (JSONB), fallbackOrder                                                                                                    |
| `ModelCapability`    | provider, model, checkedAt, jsonOk, contextOk, tier                                                                                                                               |
| `Project`            | id, workspaceId, title, slug, mode (`guided` \| `autopilot`), brandSnapshot (JSONB), status                                                                                       |
| `Step`               | projectId, kind (enum of 12 steps), **state** (state machine), lockedAt, staleReason, **version** (optimistic concurrency)                                                        |
| `Artefact`           | id, stepId, kind (`pitches`, `research`, `hooks`, `beats`, `script`, `voice`, `timeline`, `styleframes`, `scenes`, `mix`, `render`, `qc_report`, `publish_kit`), currentVersionId |
| `ArtefactVersion`    | id, artefactId, n, parentVersionId, **content (JSONB)**, assetIds[], createdBy (`user` \| `ai`), modelUsed, note, approvedAt                                                      |
| `Job`                | id (= BullMQ id), stepId, clipId, speechId, queue, kind, state, progress, attempts, error (JSONB), idempotencyKey (unique), requestId, startedAt, finishedAt                      |
| `Asset`              | id, workspaceId, kind, storageKey, mime, bytes, sha256, licence (JSONB for audio), meta (JSONB: duration, loudness, dimensions)                                                   |
| `AssetUsage`         | assetId, artefactVersionId                                                                                                                                                        |
| `UsageRecord`        | jobId, provider, model, inputTokens, outputTokens, costMicros, gpuSeconds                                                                                                         |
| `Clip`               | workspaceId, title, script, seconds, format, content (JSONB: preview, renders, summary, findings, revision), deletedAt: a standalone animation (F30)                              |
| `Speech`             | workspaceId, title, text, content (JSONB: lines with ids, textId, pace, takes, the narration), deletedAt: standalone text to speech (F31)                                         |
| `Lesson`             | workspaceId, source (`user`), text, appliesTo (stages[])                                                                                                                          |
| `Comment`            | artefactVersionId, anchor (JSONB: line id / beat id / frame), body, resolvedAt                                                                                                    |
| `Notification`       | workspaceId, userId? (for accounts), type, payload, dedupeKey (unique: kind and job), readAt                                                                                      |

**Why JSONB for content:** each artefact kind has its own shape (a script is lines with IDs, a timeline is sentences and words). The shape is defined **once** as a Zod schema in `packages/shared`, validated on every write, and stored as JSONB. That gives flexibility without losing type safety.

---

## 6. The pipeline

### 6.1 Steps

| #   | Step kind     | Produces                                            | Worker queue             | Checkpoint                 |
| --- | ------------- | --------------------------------------------------- | ------------------------ | -------------------------- |
| 0   | `pitches`     | Pitch[]                                             | `llm`                    | pick one                   |
| 1   | `research`    | facts + outline                                     | `llm` (+ fetcher)        | approve                    |
| 2a  | `hooks`       | 5 hooks                                             | `llm`                    | pick one                   |
| 2b  | `beats`       | beat sheet                                          | `llm`                    | approve                    |
| 2c  | `script`      | script + lint report                                | `llm`                    | approve → **lock**         |
| 3   | `voice`       | per-line audio + QC                                 | `tts` (GPU) + `media`    | approve → **lock**         |
| 4   | `timeline`    | `timeline.json`                                     | `align`                  | none (shown with 5)        |
| 5   | `styleframes` | frames, model sheet, animatic                       | `render` (GPU)           | approve                    |
| 6   | `scenes`      | scene graph + previews                              | `render` (GPU)           | approve per batch          |
| 7   | `sound`       | cue sheets + master mix                             | `media`                  | approve picks, approve mix |
| 8   | `render`      | final file + QC report                              | `render` (GPU) + `media` | final watch                |
| 9   | `publish`     | titles, description, chapters, captions, thumbnails | `llm` + `render`         | pick                       |

### 6.2 Step state machine (`packages/shared/src/step-machine.ts`)

```mermaid
stateDiagram-v2
  [*] --> blocked: inputs not approved
  blocked --> ready: upstream approved
  ready --> queued: user starts / autopilot
  queued --> running: worker picks up
  running --> awaiting_review: draft produced
  running --> failed: error
  failed --> queued: retry
  awaiting_review --> queued: request changes / regenerate
  awaiting_review --> approved: approve
  approved --> locked: lockable step (script, voice)
  approved --> stale: upstream changed
  locked --> stale: upstream unlocked
  stale --> queued: re-run
```

- Transitions are **pure functions**, unit-tested exhaustively (`F06-T01`). The API applies them inside a transaction with a `version` check, so two approvals can't both win (`F07-T07`).
- **Staleness, not deletion:** when the script is unlocked, downstream steps become `stale` and keep their outputs until re-run (`F07-T02`).
- **Autopilot** walks `ready → queued` automatically until it reaches a checkpoint the user marked required.
- **Built in M3a.** `next(step, action)` gives a step's own move and `plan(steps, kind, action)` the whole pipeline's: approval opens the next step, and changing an approved input marks later drafts `stale` (later steps without a draft go back to `blocked`). An input can't change while a later step is running on it. `RUNNABLE_STEPS` lists the steps whose runners exist (Pitches, Research, Hook lab, Beat sheet, Script and Voice); the API refuses to run the others.
- The API applies a plan inside one transaction, updating each step only where its `version` and state still match, and returns 409 with a plain sentence otherwise (`F07-T07`). Run and request-changes take an `Idempotency-Key` header, stored on `Job.idempotencyKey` (`F23-T05`).
- The worker claims a `step_run` job only while it is still `queued`, and writes the new `ArtefactVersion`, the `UsageRecord`, the job result and `awaiting_review` in one transaction that checks the step is still `running`, so a cancel during generation keeps nothing.

**Research (M3b).** The project endpoint `POST /workspaces/:workspaceId/projects/:projectId/research/pdf` accepts a raw PDF and returns ordered text pages from `pdftotext`. The normal step run carries `research` with links, extracted pages and a search flag through BullMQ. Source text therefore passes through Redis and the configured Research model chain. Artefact versions retain citations and quotes. The PDF file itself stays out of storage.

The worker uses the approved pitch. For Auto research, the optional `autoProvider` field selects a connected Claude Code or Codex account and requires a loopback request. The worker rechecks authorization and uses only that provider for discovery and drafting. Discovery permits Claude WebSearch or Codex live search. The adapter requires a search event and extracts candidate URLs from the final answer. Drafting runs with search disabled. The saved Research model chain remains unchanged.

For manual drafts, optional Gemini search runs first and records its own token usage, excluding separate search fees. Only grounding metadata supplies discovered URLs. The worker validates each URL and redirect, checks all resolved addresses with `ipaddr.js`, and pins a public address per connection. Each fetch has a 10 s deadline and a 2 MB cap. `htmlparser2` extracts visible article text, capped at 24,000 characters per site. Numbered excerpts go into a delimited data block. The worker resolves each citation against those excerpts, checks quotation wording and validates the outline length before saving a draft.

**Hook lab and Beat sheet (M3c).** The worker loads approved versions, excludes disputed and unverified facts, and runs the saved `hooks` and `beats` model chains independently. `packages/shared/src/story.ts` checks the five styles, estimated timing and pairwise token-set Dice similarity. Hooks store their original words-per-minute estimate from `Workspace.profile.wordsPerMinute`, defaulting to 150. The chosen hook becomes the first beat. The remaining whole seconds are allocated proportionally to model estimates with a one-second minimum. Version writes validate the opening and total duration. The voice preview endpoint accepts optional text up to 400 characters, applies the pronunciation dictionary and uses the resulting text in the existing cache key.

**Script (M3d).** The worker uses the Script model chain with the approved beats and verified, undisputed facts. It preserves the opening and assigns UUIDs to narration lines. Each version records the Research version ID and one-based fact references. The project route `POST /script/rewrite` queues an independent proposal. Only an explicit version save persists edits.

The editor and approval handler share `lintScript` in `packages/shared/src/script.ts`. Workspace routes `GET/PUT /script/settings` and `POST /script/spelling` use the workspace profile. The API uses nspell with dictionary-en and dictionary-en-gb for local spelling checks. The build copies both dictionaries alongside the bundle for runtime file access. Approval checks the saved version again, rejects errors and stores warning reasons by finding ID as part of the lock.

### 6.3 One step, end to end

```mermaid
sequenceDiagram
  participant W as Web
  participant A as API
  participant D as Postgres
  participant Q as Redis/BullMQ
  participant K as Worker
  participant P as Provider / tool

  W->>A: POST /projects/:id/steps/script/run (Idempotency-Key)
  A->>A: auth · validate · check state = ready
  A->>D: tx: step.state = queued, insert Job
  A->>Q: add job {stepId, requestId}
  A-->>W: 202 {jobId}
  W->>A: GET /jobs/:id/events (SSE)
  Q->>K: job
  K->>D: step.state = running
  K->>P: adapter.generateStructured(...)
  K-->>Q: publish progress
  Q-->>A: progress (pub/sub)
  A-->>W: event: progress
  K->>D: tx: insert ArtefactVersion, UsageRecord, step.state = awaiting_review
  K-->>Q: publish done
  A-->>W: event: done
  W->>A: GET /artefacts/:id (TanStack Query invalidation)
```

---

## 7. AI provider layer (`packages/ai`)

### 7.1 Interface

```ts
export interface LlmAdapter {
  readonly provider: LlmProviderId; // "anthropic" | "openai" | "gemini" | "ollama" | "lmstudio"
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  generateText(req: TextRequest, signal?: AbortSignal): Promise<TextResult>;
  streamText(req: TextRequest, signal?: AbortSignal): AsyncIterable<TextChunk>;
  generateStructured<T>(
    req: TextRequest,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<StructuredResult<T>>;
  testConnection(): Promise<ConnectionReport>; // latency, models, auth ok
}

export type TextResult = { text: string; usage: Usage; model: string; finishReason: FinishReason };
```

- **Adapters:** `anthropic.ts`, `openai.ts`, `gemini.ts`, `openai-compatible.ts` (used by **Ollama** and **LM Studio**, which both expose an OpenAI-compatible endpoint).
- **Structured output:** use the provider's native JSON or tool mode where available; otherwise prompt for JSON, parse, validate with Zod, and repair once by sending the validation errors back. Still invalid → `SchemaError` (`F04-T02`).
- **Errors** are normalised into `AuthError`, `RateLimitError`, `ProviderUnavailable`, `SchemaError`, `ContextTooLong`, so retry and fallback logic never looks at provider-specific codes (`F04-T04`).

### 7.2 Registry (the allowlist)

`packages/ai/registry.ts` is the **only** place a provider or model is declared:

```ts
export const LLM_REGISTRY = {
  anthropic: { kind: "cloud", auth: "apiKey", models: { "claude-opus-5-5": {...}, "claude-sonnet-5-5": {...}, "claude-haiku-5-5": {...} } },
  openai:    { kind: "cloud", auth: "apiKey", models: { /* tested models */ } },
  gemini:    { kind: "cloud", auth: "apiKey", models: { /* tested models */ } },
  claudeCode: { kind: "cli", auth: "none", defaultModel: "sonnet" },
  codex: { kind: "cli", auth: "none", defaultModel: "default" },
  antigravity: { kind: "cli", auth: "none", defaultModel: "gemini-4-hydrogen-medium" },
  ollama:    { kind: "local", auth: "none", defaultBaseUrl: "http://localhost:11434", discover: true, minParamsB: 7 },
  lmstudio:  { kind: "local", auth: "none", defaultBaseUrl: "http://localhost:1234/v1", discover: true, minParamsB: 7 },
} satisfies Registry;
```

Each cloud model entry has: context window, max output, price per million tokens, structured-output support and a **tier** per stage (`recommended` \| `supported` \| `weak`). Local providers **discover** their models, and each discovered model gets a tier from the **capability check** (`F04-T09`).

### 7.3 Prompts

- **Genre, tone and channel (23 December):** `packages/shared/src/direction.ts` defines the genres (labels, hook types, research mode, linter rules from `lint-rules.ts`), tones and lengths (`videoSpec`: range, end screen, hook, stops, batches). `packages/ai/src/prompts/genres.ts` holds the words each genre puts in the stage templates and `tones.ts` the mood added after them. The worker's `directionFor` joins the brief, the channel profile and the lessons for a step. Science must stay the studio's original text: `science.test.ts` compares it with `golden/science.json`.
- Prompts live in `packages/ai/src/prompts/<stage>.ts` as typed functions: `(input: ScriptPromptInput) => Messages`. They're versioned (`promptVersion` is stored on each `ArtefactVersion`) so outputs can be traced back.
- Every prompt gets the workspace **house rules** and **lessons**.
- **Untrusted text** (fetched pages, PDFs, uploads) is wrapped in clearly delimited data blocks, and the system prompt tells the model to treat it as data only (`F04-T13`).

### 7.4 Execution in the worker

```
resolve StageModelSetting → [primary, ...fallbacks]
for each model:
  try adapter.generateStructured(...)  (timeout, AbortSignal from job cancel)
  on RateLimitError / ProviderUnavailable → next model
  on AuthError / SchemaError (after repair) → fail, no fallback
record UsageRecord (model actually used, tokens, cost)
```

### 7.4a Local runtimes

- **Discovery (M2a):** the API probes Ollama (`GET /api/version`, `GET /api/tags`) and LM Studio (`GET /api/v1/models`, falling back to the OpenAI-compatible `GET /v1/models`) at their default addresses, or at `OLLAMA_URL` and `LMSTUDIO_URL`. Inside Docker these point at `host.docker.internal`. Probes have a short timeout and never save anything; connecting a runtime creates a `ProviderCredential` with a base URL and no key.
- **Calls:** Ollama uses its native `POST /api/chat` with `format` set to the JSON Schema; LM Studio uses its OpenAI-compatible `POST /v1/chat/completions` with a `json_schema` response format.
- The API detects GPU memory with `nvidia-smi`, `rocm-smi` or `system_profiler` using argument arrays and a short timeout. It caches hardware for five minutes. A manual GPU setting in the workspace profile overrides detection. The API compares the catalogue's memory estimates with available graphics memory and RAM and checks free space before queueing an Ollama download.
- The worker runs `pull_model` and `check_model` on the `llm` queue. It streams Ollama's `POST /api/pull` progress into the job result, watches for cancellation, and automatically checks each downloaded model. Checks measure structured output, long context and speed. Results are stored in `ModelCapability` by runtime and model. A failed check leaves a completed download installed.
- AI providers polls `GET /workspaces/:workspaceId/local/setup` once a second during local jobs. When an id leaves the active list, the page reads `GET /jobs/:id` for the outcome and refreshes runtime discovery and stage options. SSE is planned for F23.
- **Workspace until M1:** a single built-in local workspace (fixed id) owns providers and stage settings. Routes already take `:workspaceId`, so accounts only change who may resolve it.
- **Demo mode** disables discovery, hardware checks and downloads, and stores no keys: the provider routes answer 404 there, except `GET /registry`.
- **As built in M2a:** `packages/ai` holds the registry, the five adapters (official SDKs for Claude, OpenAI's Responses API and Gemini; plain HTTP for Ollama and LM Studio), the structured-output repair round, the fallback runner, prompts and AES-256-GCM sealing. Each sealed key is bound to its workspace and credential row as associated data. The worker's `llm` queue runs the sample pitch through the stage's chain and writes the result and a `UsageRecord`; the page polls `GET /jobs/:id` once a second until the SSE stream (F23) replaces it.

Home and AI providers share the pitch job endpoint and the `usePitchJob` hook. The provider test defaults to one pitch. Home sends `count: 3`. The worker checks the returned pitch count. The client keeps one job reference per screen in memory and polls by id. Rechecking status never submits another generation request.

### 7.4b Personal CLI accounts

`GET /workspaces/:workspaceId/cli` checks sign-in through the installed CLI. Connection tests use the same path through the adapter. A CLI credential stores only a provider reference and display metadata. Login files remain under the CLI's control. Discovery, connection, tests, stage selection and submission with a CLI in the chain require a loopback request. The worker checks the server-issued job flag before using a signed-in CLI. The demo router exposes no CLI endpoints.

The host API and worker must run under the same OS account with the executables on PATH. Commands run without a shell in temporary directories, with fixed arguments, an allowlist of environment variables, stdin for creator content and a three-minute generation timeout. Claude Code uses safe mode with tools disabled except for the WebSearch tool during Auto research discovery. Codex runs in an ephemeral read-only session with user configuration ignored and shell tools disabled. Antigravity uses sandboxed streaming mode. The worker validates structured responses and keeps raw command diagnostics out of the job. CLI models have no posted API token price in Animatrix. Usage rows record zero direct API cost and the interface says **Account plan**. Provider quotas, model access and overage settings still apply.

### 7.5 TTS layer (`packages/tts`)

**Style frames (F15).** The `styleframes` step runs on the LLM queue with its own stage settings and the existing host-only checks for CLI credentials. The API and worker both use `readStageChain` to inherit Script only when no Style frames settings exist. A failed explicit chain never spills into Script. The worker plans a board at line starts and named cues, splitting short readings near aligned words until there are eight boards. It samples up to ten key frames across the ordered sequence. The model supplies layered vector paths, palette roles and shot layouts, never executable components or HTML. The worker binds each shot to the approved timeline version, line ID and start time. The project snapshot, workspace brand kit or default palette supplies colours. The set retains those colours for later versions.

New sets store a neon or flat treatment per board and a mixed or fixed selection on the set. Legacy sets retain Studio and Print. The web renderer uses the same SVG scene at local frame zero for the still and at the narration clock for playback. The 720p60 animatic takes its 3.5% camera push around 50% × 45% and 42-frame iris from video-studio’s Present animatic. Red Hat Display and JetBrains Mono are confined to video art. Sound-off keeps the audio clock running. Timing edits invalidate the set. Per-frame comments, selections, decisions and the chosen look are stored as artefact versions. Requested revisions reuse the model sheet and replace only marked boards. The API verifies board starts, line references and timing version on saves, restores and approval. A future render composition can use the same placements, geometry, camera motion and timing.

**Timing (M4d).** Voice approval writes a timeline artefact in the same transaction. Both master builders already force-align the final clips with MMS. The API reuses those measurements. Timing has no approval gate. Editing through `POST /steps/timeline/versions` requires the locked build ID and the current step version. The server accepts gap, hold, cue and boundary edits and reconstructs the map from Voice and Script. A restore must belong to the current build.

The exported `timeline.json` contains `total` in seconds, ordered lines with presentation IDs such as `s01`, stable script UUIDs, original clip positions, adjusted starts, durations, and local word spans. Add the line start once for absolute word times. Cues bind to the script UUID and word index, with absolute times recalculated on every edit. Shared `at(timeline, lineId, word, fps, occurrence)` resolves one-based occurrences to rounded frame indices. The browser previews pause changes by slicing the approved mono PCM master and inserting silence. Future renders must use the same source offsets and adjusted starts.

**Recorded narration (M4c).** The project endpoint `POST /voice/recordings` accepts one raw audio body. The API streams up to 500 MB into temporary storage, validates the format, audio stream and sample rate with FFprobe, then moves the source to `voice/<project>/recordings/<script-version>/<recording-id>`. The browser converts each MediaRecorder take to 48 kHz mono PCM. The Voice run request uses mode `recording` with one recording ID for the whole reading or one per script line in order. The API checks ownership against the locked version. Only IDs travel through the queue.

The worker skips synthesis, applies noise reduction and EQ, and runs the MMS encoder in overlapping windows and aligns the complete script to the joined frames. It cuts full uploads between adjacent lines and checks each clip independently with local Whisper. Separate browser takes already have line boundaries. The normal QC, register checks, mastering and alignment run on individual clips. The build preserves pauses in continuous recordings. Recorded versions are attributed to the user and follow the usual review and lock flow. Original files remain in local storage.

**AI narration (M4b).** The project step run endpoint accepts a `narration` request with mode `generate`, `redo` or `pick`. The API requires the locked Script version. It snapshots the default voice and pronunciations for the first run and keeps them for retakes. Jobs use the `tts` queue and the worker GPU lock. With `ANIMATRIX_VOICE2` configured, local Qwen runs the installed `voice2.py auto` in a per-build folder through the `video_studio` Python tool. The executable path comes only from the host environment. The tool writes the locked script and a voice plan, observes progress and word alignments, then maps the original WAVs, MP3, timings and QC back to stable app IDs. It uses the original Aiden register and measures other voices from their first batch. Qwen releases the GPU before Whisper, and MMS runs on CPU. The on-demand preview launcher shares an exclusive device lock. Other providers and installations without the script use the adapter-based route with CPU transcription. The ranker checks paragraph and line measurements against that reference. If no take passes after retries, the least-wrong take is available for review. Approval requires a recorded override for each outstanding failure.

For manual changes and the adapter route, `voice_build` masters each chosen take at −19 LUFS, splits paragraphs by forced alignment, checks the resulting clips and joins them with 0.35 s paragraph gaps or 0.9 s section gaps. A line replacement reuses unchanged mastered clips and word spans and updates subsequent offsets. The voice artefact links to the script ID, take IDs and build ID and stores the timing, waveform and checks. The API serves the current version’s WAV, MP3 and take WAVs at `/projects/:projectId/voice/audio/:file` under the workspace. Only worker builds and restores can supply file references. The host worker needs FFmpeg, an absolute `PIPELINE_PYTHON` path and the Whisper and MMS models.

Same pattern: `TtsAdapter.synthesize({ text, voiceId, settings: { speed, style, seed } }) → WAV 48 kHz mono`, plus `listVoices` and `testConnection`. Adapters: `qwenLocal` (HTTP to the Qwen3-TTS voice server at `TTS_URL`, started on demand), `elevenlabs` (official SDK, `pcm_24000`) and `openaiTts` (official SDK, `gpt-4o-mini-tts`, raw PCM). Each converts its output with ffmpeg (`aresample=48000`, `atempo` for speed where the provider has none), so the API and worker images install ffmpeg. **Own recording** isn't an adapter; it's an upload path that goes through the same QC and alignment.

- Voice credentials are `ProviderCredential` rows with `kind: tts`, sealed like LLM keys. The default voice, the pronunciation dictionary and the voice profile live in `Workspace.profile` (`voice`, `pronunciations`, `voiceProfile`).
- The API applies the dictionary (`applyPronunciations`, whole words only) to the preview text and hashes provider, voice, settings and text into a cache key. A cached `VoicePreview` returns at once; otherwise a `voice_preview` job goes on the `tts` queue and the browser polls `GET /jobs/:id`, then plays `GET /voice/previews/:id`.
- The voice profile is measured in the API from the uploaded clip (raw request body, 30 MB limit): median pitch by YIN, integrated loudness per BS.1770-4 and spectral tilt from third-octave bands.
- **The local voice** (`packages/tts/src/runtime.ts`): the environment is Animatrix's own (`<data>/voice-runtime/env`, recorded in `state.json`) or the creator's (`PIPELINE_PYTHON`, if it imports the voice packages); the models are found in the shared Hugging Face cache. `GET /workspaces/:id/voice/local` reports the card, disk, parts and a verdict (ready, install, cloud, no space, no Python); `POST …/install` queues a `voice_setup` job on the `tts` queue that builds the environment with uv, downloads missing models with byte progress (resumable), records what it downloaded and starts the server; `POST …/cancel` stops it; `DELETE …` removes only what Animatrix installed. The routes are host only.
- The voice server starts detached when an adapter call finds nothing at a local `TTS_URL` (`ensureVoiceServer`, from the API and the worker), loads the weights per job under the shared device lock, and exits after `VOICE_IDLE_EXIT` seconds idle. The worker's audio tools use the installed environment when `PIPELINE_PYTHON` isn't set.
- **Docker (`docker-compose.gpu.yml`):** the `voice` target runs the server with no idle exit; `worker-gpu` puts Node and the worker on the same Python environment, so the audio tools run on the card. Both request the GPU (`gpus: all`) and share a `models` volume (`HF_HOME=/models`), which the API mounts read-only to see what's installed. The API can't see the card from its container, so the Local voice check uses the GPU the voice server reports in `/api/status`.
- Without the overlay, a voice server on the host must listen on `0.0.0.0` (`TTS_HOST=0.0.0.0`) to be reachable at `host.docker.internal:8765`.

### 7.6 Secrets

- Keys are encrypted with **AES-256-GCM** using a 32-byte key from `ANIMATRIX_KEK` (environment, never in the database). Each row stores `iv`, `authTag` and `keyVersion` so keys can be rotated (`F04-T12`).
- The decrypted key exists only in worker memory for the duration of a request.
- pino has a **redaction list** (`*.apiKey`, `authorization`, `cookie`, …) and a test proves it (`F04-T05`).

---

## 8. Worker and media runtime

### 8.1 Queues

| Queue    | Concurrency | Notes                                                                                                            |
| -------- | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| `llm`    | 8           | Network-bound; per-provider rate limiter                                                                         |
| `tts`    | 1           | Needs the **GPU lock**                                                                                           |
| `align`  | 2           | CPU (forced alignment runs on CPU to keep the GPU free)                                                          |
| `render` | 1           | Needs the **GPU lock**; chunks are child jobs (BullMQ **flows**) so a crash resumes from the last finished chunk |
| `media`  | 2           | ffmpeg, mixing, QC scans                                                                                         |

**GPU lock:** a Redis lock (`SET animatrix:gpu:lock <jobId> NX PX 60000`, renewed every 20 s and released only by its owner) so a TTS job and a render never share the 6 GB GPU (`F23-T03`). Built in `apps/worker/src/gpu-lock.ts`; local voice previews take it and unload Ollama's models first.

### 8.2 Python tools contract (`services/pipeline-py`)

Every tool is a CLI with one JSON contract:

```
python -m animatrix_tools <tool> --input job.json --output result.json
stdout: newline-delimited JSON progress events  {"type":"progress","pct":42,"stage":"aligning","msg":"s14"}
exit 0 = success (result.json written), 2 = validation error, 1 = failure (stderr has the reason)
```

- The Node runner (`apps/worker/src/runners/python.ts`) spawns the process, parses progress lines and forwards them, enforces a timeout, and **kills the whole process group** on cancel (`F23-T02`).
- Input and output schemas are defined in Zod and exported as **JSON Schema**; pytest validates the Python side against the same files, so both sides agree.
- Tools: `video_studio`, `align`, `voice_qc`, `voice_rank`, `voice_build`, `clean_voice`, `split_sentences`, `analyse_track`, `music_vocals`, `mix`, `mask_scan`, `loudness`, `layout_audit`, `frame_scan` (black and frozen frames), `number_check`, `captions`.

**Built in M4a.** `services/pipeline-py` (package `animatrix_tools`) has `voice_qc`, `voice_rank` and `align`, ported from video-studio's `voice2.py` and `align.py` with their tuned thresholds, plus a dependency-free `selftest` for the contract. The rules (`rules.py`: accuracy, pace, pauses, drawl, hush, ranking) are pure Python and re-apply to stored measurements. `voice_qc` transcribes with Whisper large-v3-turbo on the selected device (audio is resampled to 16 kHz first: handed 48 kHz, the pipeline mishears), then aligns with MMS on the processor, measures effort and signal health, and checks multi-line takes line by line. Hard words (names the recogniser can't spell) are the pronunciation dictionary's words and the parts of how they're said. The hush reference must be the voice in use: Aiden's register (139 Hz) misjudges other voices.

- The Zod schemas live in `packages/shared/src/tools.ts`; `bun run --cwd packages/shared tool-schemas` writes them to `services/pipeline-py/schemas`, a shared test fails when the files drift, and the Python tests check outputs against them with a small standard-library checker.
- The Node runner is `apps/worker/src/runners/python.ts` (`runTool`). It validates the job, spawns the tool in its own process group, forwards progress, enforces a timeout and stops the whole group on timeout or cancel (`F23-T02`). Exit 2 becomes an `invalid` error and exit 1 a `failed` one, each with the last line of stderr.
- The tools run with `PIPELINE_PYTHON`: the local TTS service's environment (torch with CUDA, torchaudio, transformers, librosa). The Docker images don't include it, so steps that use these tools need the worker on the host, like signed-in accounts and the graphics card. `bun run test:py` runs the Python tests; on a plain `python3` only the normaliser tests skip.
- Large files go to `LocalStorage` (`@animatrix/shared/storage`) under `ANIMATRIX_DATA_DIR` (`.data` in the repository by default, the `appdata` volume at `/data` in Docker). Keys are relative paths checked against escaping the folder; writes are atomic.

**Built in M6a (sound).** `mix` is video-studio's `mix.py` (and `mask_scan.py`): voice, effects and music on the animation's clock (cues `sNN`, `sNN:word`, `sNN:end`, `sting`, `end`, `cue:NAME`, `t:SECONDS`, with the 0.05 s lead on words), hits levelled on their loudest 400 ms relative to the narration, beds and music on integrated loudness, ducking from the word timings, the music ceiling, the look-ahead limiter and mastering to −14 LUFS and −1 dBTP, then the masking scan of the stems. `sound_analyse` measures effects (onset, peak, loudness, short clicks padded) and maps music (`music_map.py`: tempo, sections snapped to beats, loudness, the ending), with the vocals check (`music_vocals.py`, Whisper) for new music.

### 8.3 Renderer (`packages/renderer`)

**Step 8 (F18–F19).** The generic step job goes to the single-consumer `render` queue. It uses the TTS GPU lease, no provider calls and no model usage record. The job snapshots scene source into an isolated working directory, prepares the fixed kit and clock, and keys the chunk cache on the animation version, source, kit, public assets and encoder settings. Each completed picture chunk is published by rename and reused only after SHA-256 and frame-count checks. A restarted job can reclaim its running row. The 30 fps composition samples alternate frames on the original 60 fps clock.

The versioned report identifies the mix, animation, timeline and output job. The API serves only the current render's master and proxy with byte ranges. An approved override is stored with the report. The `render_qc` tool compares the encoded AAC with the mix by cross-correlation at up to 12 audible windows. AAC is lossy. It checks for offset and similarity, without expecting identical sample values. The layout sweep supplies SVG labels for Hunspell and comparison with verified facts. Whisper runs offline. Review remains necessary for non-text artwork, semantic correctness and visible motion.

### Publishing kit (F20)

The `publish` step uses the configured model chain and saves a `publish_kit` artefact tied to the approved render version. The model supplies structured artwork primitives, never executable drawing code. Shared functions derive the description, chapters and captions from saved text, the timeline and the sound ledger. Word boundaries use aligned timings where available, with interpolation for unmatched token counts. The API checks the render identity on saves, restores, approvals and downloads.

`GET /workspaces/:workspaceId/projects/:projectId/publish/:file?v=<kit version id>` serves cover-0.jpg through cover-2.jpg and captions.en.srt or captions.en.vtt for review. Only an approved kit can export kit.zip. The API host needs python3, Pillow and DejaVu Sans Bold. The bundled kit.py renders 1280 × 720 JPEG illustrations and streams the master, text, captions, credits and covers into a ZIP64 archive with a SHA-256 manifest. No upload occurs.

The shared profile and render plan in `packages/shared/src/studio.ts` reproduce video-studio’s timing and encoder settings. **Built in M5a:** `packages/renderer` holds video-studio's Remotion kit as written there (`kit/`, prettier and ESLint leave it alone, its own `tsconfig`), video 4's scenes as reference, the fixed workspace entry (`template/`), and the Node side: `prepareWorkspace` (a per-project Remotion folder with a copy of the kit, the clock as `src/timing.ts` with video 4's `W`, `WE`, `L`, `LE` and `CUE`, the brief and the narration master; `node_modules` links to the renderer's), `typecheck`, `bundleWorkspace` (`@kit` aliased to the workspace's copy), `stills`, `audit` (the `Audit` composition, every 6th frame, no screenshots) and `preview` (quarter size, CRF 18, AAC). Vulkan GL first, software GL on failure. `ANIMATRIX_CHROME` points it at an existing headless Chrome instead of Remotion's download. The worker's Animation job (`apps/worker/src/queues/animation.ts`) runs the scenes chain as a coding agent through the CLI adapter's `runAgent` (only `src/` writable, only the workspace's three tools), then checks and previews the work itself. The 4K export and QC are still planned. The Sound step (`apps/worker/src/queues/sound.ts`) uses the same workspace: the designer may write only `sound/` and run `./tools/synth` (its numpy synthesis in a bubblewrap sandbox: no network, read-only system and Python, the kit in `sound-kit/`, only the output folder writable), `./tools/mixdown`, `./tools/check` and `./tools/still`, with web search to find pages for new picks. The worker restores everything else, checks every placed sound is in the library or `sound/own`, mixes, sends misses back for two rounds and joins the approved batch previews with the mix for review. The sound library is `Asset` rows (`kind: audio`) with a `SoundCredit` licence and `SoundAssetMeta` (name, role, measurements, vocals, origin) under `library/sound/` in the data folder; `apps/worker/src/scripts/import-sound-library.ts` fills it from video-studio. The approved timeline fixes audio and word positions. A deliberate 50 ms visual lead applies to animation triggers only. The final preset uses a 1920 × 1080 logical stage, 3840 × 2160 at 60 fps, H.264 CRF 12 slow, BT.709, JPEG quality 100 and six concurrent frames. Render eight muted frame ranges, then mux the approved 48 kHz stereo master once with AAC at a target of 384 kb/s. Target −14 LUFS and a true peak at or below −1 dBTP.

- The existing Remotion `studio` code becomes a package: **scene library** (`scenes/`), **shared rigs** (`shared/Human.tsx`), **timing helpers** (`at(lineId, word)` reading `timeline.json`), compositions generated from a project's **scene graph** (JSON stored as an artefact).
- Rendering: `@remotion/renderer` `renderMedia` per chunk with `--gl=vulkan`, falling back to software GL on failure (`F18-T04`); chunks joined losslessly with ffmpeg, then muxed with the master audio.
- Preview in the browser uses `@remotion/player` with the same compositions and low-res props.
- **Licence note:** Remotion is free for individuals and companies of up to 3 people; anyone hosting Animatrix commercially at a larger scale needs a Remotion company licence. This is stated in the README.

---

## 9. API design

REST, JSON, versioned under `/api/v1`. All bodies are validated with Zod schemas from `packages/shared`. Errors follow **RFC 9457** problem details:

```json
{
  "type": "https://animatrix.dev/errors/step-locked",
  "title": "Step is locked",
  "status": 409,
  "detail": "The script was locked on 15 Dec.",
  "requestId": "req_…"
}
```

### Main routes

| Area          | Routes                                                                                                                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth          | `POST /auth/signup` · `/auth/signin` · `/auth/signout` · `/auth/signout-all` · `/auth/verify` · `/auth/reset/request` · `/auth/reset/confirm` · `GET /auth/oauth/:provider` · `/auth/oauth/:provider/callback` · `GET /me`         |
| Workspaces    | `GET/POST /workspaces` · `GET/PATCH/DELETE /workspaces/:id` · `/workspaces/:id/members` · `/workspaces/:id/brand-kit` · `/workspaces/:id/topic-queue`                                                                              |
| Providers     | `GET/POST /workspaces/:id/providers` · `PATCH/DELETE /providers/:pid` · `POST /providers/:pid/test` · `GET /workspaces/:id/local` · `GET/PUT /workspaces/:id/stage-models` · `POST /workspaces/:id/sample-pitch` · `GET /registry` |
| Projects      | `GET/POST /workspaces/:id/projects` · `GET/PATCH/DELETE /projects/:id` · `POST /projects/:id/duplicate`                                                                                                                            |
| Steps         | `GET /projects/:id/steps` · `POST /projects/:id/steps/:kind/run` · `/approve` · `/request-changes` · `/unlock` · `/cancel`                                                                                                         |
| Artefacts     | `GET /artefacts/:id` · `GET /artefacts/:id/versions` · `GET /artefacts/:id/versions/:n` · `POST /artefacts/:id/versions` (manual edit) · `POST /artefacts/:id/restore/:n` · `GET /artefacts/:id/diff?from=&to=`                    |
| Animation     | `GET/POST /workspaces/:id/clips` · `GET/DELETE /clips/:cid` · `POST /clips/:cid/generate` · `/render` · `/cancel` · `GET /clips/:cid/media/:file` (F30)                                                                            |
| Library       | `GET /workspaces/:id/library` · `GET /library/sounds/:aid/file` · `POST /library/sounds?role=&title=&creator=&page=&licence=&attribution=&checked=` (raw file) · `DELETE /library/sounds/:aid` (F24)                               |
| Speech        | `GET/POST /workspaces/:id/speech` · `GET/DELETE /speech/:sid` · `POST /speech/:sid/generate` · `/redo` · `/cancel` · `GET /speech/:sid/media/:build/narration.wav\|mp3` (F31)                                                      |
| Script tools  | `POST /lint/script` (fast, synchronous) · `POST /spellcheck`                                                                                                                                                                       |
| Assets        | `POST /assets/upload-url` (pre-signed, multipart) · `POST /assets/:id/complete` · `GET /assets` · `GET /assets/:id/download-url` · `PATCH /assets/:id` (licence)                                                                   |
| Jobs          | `GET /jobs?state=&queue=` · `GET /jobs/:id` · `GET /jobs/:id/events` (**SSE**) · `GET /projects/:id/events` (SSE for the whole board) · `POST /jobs/:id/retry`                                                                     |
| Notifications | `GET /workspaces/:id/notifications` (latest 30, unread count) · `POST /workspaces/:id/notifications/read` (`ids`, or all)                                                                                                          |
| Usage         | `GET /workspaces/:id/usage?from=&to=&groupBy=` · `PUT /workspaces/:id/budget`                                                                                                                                                      |
| Demo          | `POST /demo/session`                                                                                                                                                                                                               |
| Ops           | `GET /health` · `GET /ready` · `/admin/queues` (Bull Board, admin only)                                                                                                                                                            |

### Conventions

- **Idempotency:** `POST …/run` takes an `Idempotency-Key` header; the key is unique on `Job` (`F23-T05`).
- **Optimistic concurrency:** state-changing step and artefact routes take `If-Match: <version>` and return 409 on mismatch.
- **Storage:** `GET /workspaces/:id/storage?page=` measures the data folder: per category (projects, animations, speech, Library sounds, the local voice environment, leftovers, other) and per project, animation and speech, largest first and paged. Leftovers are folders whose project, animation or speech no longer exists, Library files no sound points at (older than an hour, so an upload in progress is safe) and removed sounds no mix version mentions. `POST …/storage/clean` removes only those; items are deleted through their own endpoints.
- **Pagination:** lists that grow without limit (`GET /jobs`, `…/clips`, `…/speech`) take `?page=&pageSize=` (at most 100) and return the page with `total`, newest first with the id as a tie-breaker. Projects (`GET /workspaces/:id/projects?q=&status=&step=&month=&sort=`) filter and order a light list on the server (titles, dates, step states) and load only the page in full, returning `all`, `months` and `steps` for the filter menus. The library (`…/library?q=&type=&licence=`) is built from several tables, so the API filters and pages it in memory with `pageLibrary` (shared, also used by the e2e stub) and returns per-type `counts` and the licences present. The web app keeps the page in the address (`?page=2`), resets it when a filter changes, and shows "51–100 of 228" with previous, next and page numbers.
- **Authorisation:** one policy table (`apps/api/src/modules/auth/policy.ts`) maps `(role, action)` to allow/deny, and the `X-T01` matrix test reads the same table. Resources from other workspaces return **404**, so their existence isn't revealed.

### Built in M3a

Routes live under the workspace while the built-in local workspace stands in for accounts: `GET /workspaces/:id/studio` (Home's overview: active projects, the queue, recent approvals), `GET/POST /workspaces/:id/projects`, `GET/PATCH/DELETE /workspaces/:id/projects/:pid`, `POST …/projects/:pid/steps/:kind/run|approve|request-changes|cancel|reopen|unlock`, `GET/POST …/steps/:kind/versions`, `POST …/steps/:kind/versions/:n/restore`, `GET/POST /workspaces/:id/topic-queue`, `PATCH/DELETE …/topic-queue/:item`, `PUT …/topic-queue/order`, `GET /jobs?state=` and `GET /workspaces/:id/events` (SSE). A project's brief (topic, hook, format) is stored on `Project.brief`; a pick-one decision is stored on `ArtefactVersion.choice`. Deleting a project, a clip or a speech is permanent: the row goes (steps and versions cascade, jobs stay in the history without it), its folders in the data directory are removed (`voice/`, `animation/`, `sound/` and `render/<projectId>`, `clips/<id>`, `speech/<id>`), and the reply says how many bytes were freed. A project returns its topic to the queue; a job still writing after a clip or speech is deleted removes its own leftovers.

### Real-time

- **Built in M3a:** API and worker append events to a Redis stream per workspace (`animatrix:events:<workspaceId>`, capped near 200 entries). Each SSE client reads the stream with its own blocking connection, so the stream id is the event id and `Last-Event-ID` resumes where it stopped. The web app opens one `EventSource` in the app shell and refreshes the studio, project and job queries an event touches; the project screen also polls every 4 s while a step runs, as a fallback.
- **SSE** (not WebSockets) because updates only flow server → browser. Each event has an `id`; Redis keeps the last 200 events per job so a reconnect with `Last-Event-ID` replays what was missed (`F23-T04`).
- The web app turns events into **TanStack Query cache updates**, so the board, job pages and notifications stay in sync with no polling.

---

## 10. Frontend architecture

- **Routing:** TanStack Router (type-safe params and search params), code-split per route.
- **Server state:** TanStack Query only; no server data in Zustand. Query keys come from one factory (`lib/query-keys.ts`).
- **Forms:** React Hook Form with the **same Zod schemas** as the API (`X-T04`).
- **Feature folders:** each pipeline step has a folder with its editor, its review panel and its hooks, for example `features/script/{ScriptEditor.tsx, LintPanel.tsx, useScript.ts}`.
- **Feature data:** each feature talks to a **service interface** through TanStack Query hooks (`features/<feature>/use-*.ts`). Until an API exists, a sample implementation with clearly marked sample data stands in (for example `features/home/sample-studio-service.ts`).
- **Design system:** **Blue Pencil**, defined in [`DESIGN.md`](../DESIGN.md) and implemented in `apps/web/src/styles/tokens.css`.
  - Tailwind's default colours, sizes, radii and shadows are reset, so only design tokens can be used; `lib/cn.ts` teaches tailwind-merge the same tokens.
  - One family, Instrument Sans (self-hosted, width axis 75–100). Graphite (dark) is the default theme; Paper (light) is the `.light` class.
  - Motion (the library) for UI transitions at 120–240 ms; GSAP only for the landing page. All of it respects `prefers-reduced-motion`.
  - Components are hand-built on Radix primitives (shadcn-style, customised to the tokens); command palette (cmdk); toasts (sonner).
  - Every data view has four designed states: **loading** (skeleton), **empty** (rough sketch + one action), **error** (message + retry), **success**.
  - Visual QA: `bun run qa:visual -- <routes>` captures five viewports in both themes and checks overflow, console errors and clipped text.
- **Editors:**
  - Script: TipTap with custom nodes (line with ID, Visual, Job), lint decorations, inline AI diff.
  - Voice: wavesurfer.js with word regions from the timeline; A/B take compare.
  - Timeline: canvas waveform + word lane + cue lane, virtualised for 15-minute videos.
  - Scenes: `@remotion/player` with frame-accurate scrubbing.

---

## 11. Security

| Concern          | Measure                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Passwords        | Argon2id (memory-hard), breached-password check (HIBP k-anonymity)                                                                   |
| Sessions         | Random 256-bit IDs stored **hashed**; httpOnly, Secure, SameSite=Lax cookies; rotation on sign-in                                    |
| CSRF             | Double-submit token on all state-changing routes; SameSite cookies                                                                   |
| Input            | Zod on every route; body size limits; strict content types                                                                           |
| Uploads          | Pre-signed URLs scoped to one key; magic-byte checks; SVG sanitising (DOMPurify server side); size limits; quotas                    |
| SSRF             | Source fetcher resolves DNS first and blocks private, loopback and link-local ranges, including after redirects                      |
| Secrets          | AES-256-GCM for provider keys; KEK from the environment; log redaction; secret scanning in CI                                        |
| Headers          | helmet: strict CSP, HSTS, frame-ancestors none, nosniff                                                                              |
| Rate limits      | Redis-backed limits on auth, generation and upload routes                                                                            |
| Child processes  | Arguments passed as arrays (never a shell string); timeouts; process-group kill; tools only read and write inside the job's temp dir |
| Prompt injection | Untrusted text wrapped as data; models can't call tools that change state                                                            |
| Dependencies     | `bun audit` / `npm audit`, Dependabot, CodeQL in CI                                                                                  |

---

## 12. Testing strategy

| Level          | Tool                                                          | Where                                       | Runs                                                        |
| -------------- | ------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- |
| Unit           | Vitest                                                        | `packages/*`, pure logic in apps            | Every commit                                                |
| Contract       | Vitest + recorded fixtures (MSW)                              | `packages/ai`, `packages/tts`               | Every commit; live re-record weekly with real keys (manual) |
| Integration    | Vitest + Supertest + **Testcontainers** (Postgres, Redis, S3) | `apps/api`, `apps/worker`                   | Every PR                                                    |
| Python         | pytest                                                        | `services/pipeline-py`                      | Every PR                                                    |
| Visual / media | Vitest + ffprobe/ebur128 + pixel diff                         | `packages/renderer`, `services/pipeline-py` | Every PR (low-res); full-res nightly                        |
| E2E            | Playwright (Chromium, Firefox, WebKit; mobile viewport) + axe | `e2e/`                                      | Every PR against the Docker Compose stack in **demo mode**  |
| Golden path    | `X-T08`: a 30-second fixture project from script to render    | CI                                          | Nightly                                                     |

- Test names start with their spec ID (`F12-T03: …`); a script in CI prints which spec tests have no implementation yet, so coverage of the spec is visible.
- **Fixtures:** recorded LLM responses, short reference audio clips (with known pitch, loudness, drawl), known-good and known-bad video clips for each QC check.

---

## 13. Environments and deployment

| Mode              | Where                                                                                                                                          | What runs                                                                                                                            | AI                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| **Full (local)**  | The user's laptop (RTX 3050)                                                                                                                   | `docker compose up`: Postgres, Redis, API, worker, web (object storage from M5); TTS service and renderer on the host for GPU access | Any provider in the registry, including local models |
| **Demo (public)** | Web on **Vercel** or Cloudflare Pages; API + worker on **Railway** / **Fly.io**; Postgres on **Neon**; Redis on **Upstash**; storage on **R2** | Same code with `ANIMATRIX_MODE=demo`                                                                                                 | None: jobs replay recorded runs (`F27`)              |
| **CI**            | GitHub Actions                                                                                                                                 | Compose stack, demo mode, CPU only                                                                                                   | Recorded fixtures                                    |

**Config:** all settings come from environment variables, validated at start-up with Zod (`packages/config/env.ts`); the app refuses to start with a bad config. See `.env.example`.

Local Compose publishes Postgres and Redis only on IPv4 loopback. The web proxy serves the app for both `/assets` and `/assets/` and caches fingerprinted files below that prefix. API and nginx access logs omit query strings, as do problem response instance paths.

**Migrations:** Prisma migrations run as a release step, never at app start-up.

---

## 14. Observability

- **Logs:** pino JSON with `requestId`, `userId`, `workspaceId`, `jobId`; redaction on.
- **Traces:** OpenTelemetry spans from the HTTP request → enqueue → worker step → Python tool (the trace context is passed to the tool in `job.json`).
- **Metrics:** queue depth, job duration per step, failure rate, render fps, LLM latency and cost per provider.
- **Errors:** Sentry in web, API and worker, with release tags.
- **Queues:** Bull Board at `/admin/queues`.

---

## 15. Architecture decisions (ADRs)

| #   | Decision                                             | Alternatives considered          | Reason                                                                        |
| --- | ---------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------- |
| 001 | Node + Express API, Python only for media tools      | FastAPI for everything           | User's main stack; Python kept where it is strongest                          |
| 002 | PostgreSQL                                           | MySQL                            | JSONB for artefact content, better JSON querying, strong Prisma support       |
| 003 | BullMQ on Redis                                      | Temporal, pg-boss                | Mature, Node-native, retries and flows built in, light to run locally         |
| 004 | SSE for progress                                     | WebSockets, polling              | One-way updates; works through proxies; simple reconnect with `Last-Event-ID` |
| 005 | Adapter pattern + allowlist registry for AI          | A third-party multi-provider SDK | Full control of errors, structured output and fallback; clear to explain      |
| 006 | Python tools as CLIs with a JSON contract            | A Python HTTP microservice       | No extra long-running service; each tool is testable on its own; easy cancel  |
| 007 | Artefact content as versioned JSONB validated by Zod | One table per artefact kind      | Flexible shapes, one versioning mechanism for all                             |
| 008 | Own auth (Argon2id + DB sessions + Arctic)           | Auth0, Clerk                     | No vendor lock-in; shows security understanding                               |
| 009 | Demo mode replays recorded runs                      | Hosted GPU                       | Free to host; recruiters see real outputs                                     |

Full ADRs go in `docs/adr/`.

---

## 16. Build plan (milestones)

| Milestone                       | Scope                                                                                                    | Done when                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **M0: Foundations**             | Monorepo, CI, Docker Compose, env validation, Prisma schema, design tokens, app shell                    | `docker compose up` gives a running, empty app; CI green              |
| **M1: Accounts and workspaces** | F01, F02, F03, F28 basics                                                                                | Sign up → onboarding → workspace with brand kit                       |
| **M2a: AI layer**               | F04 connect and choose: registry, adapters, encrypted keys, local discovery, stage models, usage records | Test connection for each provider; a sample pitch generated with each |
| **M2b: Local model setup**      | F04 hardware check, recommendations, in-app downloads, capability check and speed test; F05              | A recommended local model downloaded, checked and used from the app   |
| **M3: Writing pipeline**        | F06, F07, F08–F12, F23                                                                                   | Topic → locked script, with lint, versions and live progress          |
| **M4: Voice and timing**        | F13, F14, Python tools contract, GPU lock                                                                | Locked voice + `timeline.json` from AI voice and from an upload       |
| **M5: Animation and render**    | F16, F18, renderer package, F24                                                                          | Scene graph → preview → chunked 4K render that resumes after a crash  |
| **M6: Sound and QC**            | F17, F19                                                                                                 | Licensed mix at −14 LUFS; every QC check green on the fixture project |
| **M7: Publishing**              | F20, F27 demo mode, deployment                                                                           | Public demo URL recruiters can click through                          |
| **M8: Polish and extras**       | F15, F21, F25, F26, F29                                                                                  | Lighthouse ≥ 90, axe clean, full Playwright suite green               |
