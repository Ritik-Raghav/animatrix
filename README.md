<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/svg/animatrix-lockup-graphite.svg" />
    <img src="brand/svg/animatrix-lockup-paper.svg" alt="Animatrix" height="56" />
  </picture>
</h1>

**Turn a topic into a finished, publish-ready animated explainer video.**

Animatrix runs the whole production pipeline (pitches → research → hook → beats → script → voice → word timing → animation → sound → 4K render → automated QC → publishing kit) as a web app, with the creator approving every checkpoint. It works with cloud models (Claude, OpenAI, Gemini) or fully local ones (Ollama, LM Studio).

> **Status** The guided workflow runs through AI voice review and locking (M4b). See [Features](docs/FEATURES.md) for planned stages.

## Docs

- [Features, variations and test plan](docs/FEATURES.md)
- [Architecture](docs/ARCHITECTURE.md)

## Stack

React 19 + Vite + TanStack · Tailwind + shadcn/ui · Node 24 + Express 5 + TypeScript · PostgreSQL + Prisma · BullMQ + Redis · S3-compatible storage · Remotion 4 · Python media tools · Vitest, Playwright, Testcontainers

## Repository layout

```
apps/       web · api · worker
packages/   shared · db · ai · tts · pipeline · renderer · ui · config
services/   pipeline-py (Python media tools) · tts (Qwen3-TTS service)   (from M4)
infra/      docker-compose.yml, Dockerfiles
e2e/        Playwright tests (accessibility, layout, navigation)
docs/       spec, architecture, ADRs
```

## Getting started

Local development needs Node 24, Bun 1.4 and Docker. Install Poppler’s `pdftotext` (`poppler-utils` on Debian or Ubuntu) for PDF research and its tests. The runtime image includes it.

```bash
cp .env.example .env      # then fill in SESSION_SECRET and ANIMATRIX_KEK (see the comments)
bun install
bun run infra:up          # Postgres on :55432, Redis on :56379
bun run db:migrate
bun run dev               # web on :5173, API on :4000, worker
```

Or run everything from source in containers, at http://localhost:8080:

```bash
bun run stack:up
```

### Local video-studio narration

For the original Qwen batch workflow, set `PIPELINE_PYTHON` to the absolute path of TTS Studio’s Python interpreter and `ANIMATRIX_VOICE2` to the absolute path of your trusted `video-studio/tools/voice2.py`. Restart the worker. This path runs on the host with CUDA, FFmpeg, Qwen, Whisper and MMS installed. Each build gets its own video-studio directory.

For previews on the same GPU, start TTS Studio from the Animatrix root with the following command when port 8765 is free. This setup expects the models in the local cache. Set `TTS_STUDIO_DIR` if the installation lives elsewhere.

```bash
HF_HUB_OFFLINE=1 ~/AI/tts-studio/.venv/bin/python services/pipeline-py/preview_server.py
```

The preview server loads Qwen on demand and releases the weights after each preview. The regular TTS Studio launcher holds Qwen in memory, which can leave too little room for the batch on a 6 GB GPU. Full narration can run without a preview server once the default voice is saved.

### Animation and sound

Animation and Sound run on the host worker. Set `ANIMATRIX_CHROME` to an existing headless Chrome so Remotion downloads nothing, and `PIPELINE_PYTHON` to a Python with numpy, SciPy, soundfile and librosa (TTS Studio's). The Sound step's synthesis scripts run in a [bubblewrap](https://github.com/containers/bubblewrap) sandbox (`bwrap`) with no network and only their output folder writable.

The **Animation** page makes an animation from a script and a length, outside a project, with the same animator and checks as step 6; renders are 1080p or 4K. It needs Claude Code or Codex chosen for Animation in AI providers → Step models.

The **Text to speech** page voices pasted text with the default voice (AI providers → Voice), using the Voice step's takes, checks and master; it downloads WAV or MP3.

To bring your video-studio sounds into the library once (licences from its `shared/audio/CREDITS.md`, your own syntheses from its synthesis scripts; anything unattributed is skipped and listed):

```bash
bun run --cwd apps/worker import:sounds ~/AI/video-studio
```

## Scripts

| Command              | What it does                                                                       |
| -------------------- | ---------------------------------------------------------------------------------- |
| `bun run dev`        | Web, API and worker with hot reload                                                |
| `bun run check`      | Format check, lint, typecheck and unit tests (what CI runs first)                  |
| `bun run test:int`   | Integration tests against real Postgres and Redis (Testcontainers; needs Docker)   |
| `bun run test:e2e`   | Playwright against a running app (`E2E_BASE_URL`, default `http://localhost:5173`) |
| `bun run db:migrate` | Create and apply a migration after editing `packages/db/prisma/schema.prisma`      |
| `bun run stack:up`   | Build and start the whole stack in Docker                                          |

## Ports

| Service  | Dev   | Docker                                |
| -------- | ----- | ------------------------------------- |
| Web      | 5173  | 8080                                  |
| API      | 4000  | internal (proxied by nginx at `/api`) |
| Postgres | 55432 | 55432                                 |
| Redis    | 56379 | 56379                                 |

The host ports for Postgres and Redis are deliberately non-default, so they don't clash with other local databases.

## Licence note

Rendering uses [Remotion](https://www.remotion.dev/), which is free for individuals and companies of up to 3 people; larger companies need a Remotion company licence.
