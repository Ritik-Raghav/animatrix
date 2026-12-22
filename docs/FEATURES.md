# Animatrix: Feature Specification, Variations and Test Plan

> **Animatrix** turns a topic into a finished, publish-ready animated explainer video: pitches → research → hook → beats → script → voice → timing → style frames → animation → sound → render → QC → publishing kit.
>
> This document lists **every feature**, the **variations** a user can choose within it, the **states** the UI must handle, and the **tests** that prove it works. It is the source of truth for scope. `ARCHITECTURE.md` describes how it is built.

**Quality bar: premium.** Every feature ships with loading, empty, error and success states, keyboard access, a responsive layout, undo where it makes sense, clear copy, and automated tests. Nothing goes in that feels like a demo.

---

## How to read this document

- Each feature has an ID (`F01`…). Each test has an ID (`F01-T01`…), so tests in code can reference the spec: `it("F06-T04: rejects a script with 0 hooks", …)`.
- **Test levels:**
  - **U**: unit (pure functions, Vitest)
  - **I**: integration (API + database + queue, Vitest + Supertest + Testcontainers)
  - **E**: end-to-end (browser, Playwright)
  - **C**: contract (provider adapters against recorded fixtures)
  - **V**: visual/media (snapshot frames, audio measurements, ffprobe)
- **Priority:** **P0** = needed for v1.0; **P1** = v1.x; **P2** = later.

---

## Feature map

| ID  | Feature                                                              | Pipeline step | Priority |
| --- | -------------------------------------------------------------------- | ------------- | -------- |
| F01 | Accounts and authentication                                          | none          | P0       |
| F02 | Workspaces and channel profiles                                      | none          | P0       |
| F03 | Brand kit                                                            | none          | P0       |
| F04 | AI provider manager (LLMs)                                           | none          | P0       |
| F05 | Voice provider manager (TTS)                                         | none          | P0       |
| F06 | Projects and the pipeline board                                      | all           | P0       |
| F07 | Checkpoints, locks and versions                                      | all           | P0       |
| F08 | Topic pitches                                                        | 0             | P0       |
| F09 | Research and outline (with sources)                                  | 1             | P0       |
| F10 | Hook lab                                                             | 2a            | P0       |
| F11 | Beat sheet                                                           | 2b            | P0       |
| F12 | Script editor, linter and spell-check                                | 2c            | P0       |
| F13 | Voiceover (AI or own voice) and voice QC                             | 3             | P0       |
| F14 | Word alignment and timeline                                          | 4             | P0       |
| F15 | Style frames, model sheets and animatic                              | 5             | P1       |
| F16 | Scene builder and preview player                                     | 6             | P0       |
| F17 | Sound library, licences and mixing                                   | 7             | P0       |
| F18 | Final render                                                         | 8             | P0       |
| F19 | Automated quality checks                                             | 8             | P0       |
| F20 | Publishing kit (titles, description, chapters, captions, thumbnails) | 9             | P0       |
| F21 | Shorts generator                                                     | 9             | P1       |
| F23 | Job system and live progress                                         | all           | P0       |
| F24 | Asset library and storage                                            | all           | P0       |
| F25 | Notifications                                                        | all           | P1       |
| F26 | Usage and cost tracking                                              | all           | P1       |
| F27 | Demo mode                                                            | none          | P0       |
| F28 | App shell: settings, themes, shortcuts, accessibility                | none          | P0       |
| F29 | Admin, health and observability                                      | none          | P1       |
| F30 | Standalone animation                                                 | none          | P1       |
| F31 | Standalone text to speech                                            | none          | P1       |

---

## F01: Accounts and authentication (P0)

**Purpose:** secure sign-in. Every project, key and asset belongs to a user.

**Variations**

- Sign up / sign in with **email + password** (Argon2id hashing).
- **OAuth:** GitHub, Google.
- **Email verification** and **password reset** by one-time link (expires in 30 min, single use).
- Sessions: httpOnly, Secure, SameSite=Lax cookie; "remember me" for 30 days, otherwise 24 h idle timeout.
- Sign out on this device, or on all devices.
- Delete account (soft delete, then hard delete after 30 days; exports data first if asked).

**States:** signed out, signing in (button spinner), wrong credentials, account locked (rate limit), unverified email banner, OAuth cancelled, OAuth email already in use.

**Tests**

| ID      | Level | Test                                                                                               |
| ------- | ----- | -------------------------------------------------------------------------------------------------- |
| F01-T01 | I     | Sign-up stores an Argon2id hash, never the password; response never contains the hash              |
| F01-T02 | I     | Sign-in with a wrong password returns 401 with a generic message (no user enumeration)             |
| F01-T03 | I     | 10 failed sign-ins in 15 min from one IP+email → 429 with `Retry-After`                            |
| F01-T04 | I     | Reset link works once, then returns 410; expired link returns 410                                  |
| F01-T05 | I     | "Sign out everywhere" revokes every session row; old cookies get 401                               |
| F01-T06 | I     | OAuth callback with a forged `state` is rejected                                                   |
| F01-T07 | I     | OAuth with an email that already has a password account asks to link, never auto-merges            |
| F01-T08 | I     | CSRF: a state-changing request without the CSRF token is rejected                                  |
| F01-T09 | E     | Full sign-up → verify → sign-in → sign-out flow                                                    |
| F01-T10 | U     | Password policy: at least 10 characters, checked against a breached-password list (k-anonymity)    |
| F01-T11 | I     | Deleted account: sign-in fails, data hidden at once, hard-deleted by the cleanup job after 30 days |

---

## F02: Workspaces and channel profiles (P0)

> **Deferred (user, 2026-12-15):** the app shows no channel or workspace name for now. Build the rest of this feature only when the user asks for it again.

**Purpose:** a workspace is one YouTube channel: its default rules, voice, style and length targets.

**Built (23 December): the channel profile.** Settings → Channel holds what stays the same in every video: audience, house rules (one on each line), subscribe line, spelling, narration pace and the full-length explainer's range. Every writing, drawing and sound prompt reads the audience and house rules, with any saved lessons that apply to that step. An empty profile adds nothing. The app still shows no channel name.

**Variations**

- Create, rename, archive or delete a workspace.
- **Channel profile:** name, niche, audience (region, language, **spelling variant: British or American**), tone, target length range (for example 10–14 min), words per minute, default upload slot.
- **House rules:** free-text rules plus structured ones (no AI mentions in descriptions, hook within N seconds, cold open within N seconds). These are passed to every AI step and checked by the linters.
- **Members (P1):** owner, editor, viewer. Viewers can review and comment at checkpoints only.

**States:** no workspaces yet (onboarding wizard), one, many (switcher with search).

**Tests**

| ID      | Level | Test                                                                                                                              |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------------------- |
| F02-T01 | I     | A user cannot read or write another user's workspace (404, not 403)                                                               |
| F02-T02 | U     | Length range is validated: min < max, 1–60 min                                                                                    |
| F02-T03 | I     | Changing the spelling variant re-runs spell-check on unlocked documents only                                                      |
| F02-T04 | I     | A viewer cannot approve a checkpoint (403); an editor can                                                                         |
| F02-T05 | E     | Onboarding wizard creates a workspace, brand kit and default providers in one flow, and can be resumed after a refresh            |
| F02-T06 | I     | Deleting a workspace with running jobs asks for confirmation, cancels the jobs, then deletes                                      |
| F02-T07 | U     | Each profile field is read on its own, so one bad value never hides the rest; a new workspace's profile is empty                  |
| F02-T08 | U/I/E | A save touches only the channel's fields (voice and dictionary stay), clears a length with null and rejects a range back to front |
| F02-T09 | U     | Every step's prompt carries the audience and house rules; the web search doesn't                                                  |

---

## F03: Brand kit (P0)

**Purpose:** a consistent look across every video, thumbnail and Short.

**Variations**

- Logo uploads (SVG preferred; PNG at least 1024 px); light and dark versions.
- **Palette:** 3–8 named colours with roles (background, primary, accent, text). Contrast is checked live.
- **Fonts:** heading and body fonts from Google Fonts or an uploaded licensed file.
- **Look presets:** "Neon space lab" (dark navy, cyan, magenta, amber), "Flat pastel", "Paper cut-out", custom.
- **Intro/outro:** title card length, sound logo, end-screen layout (subscribe button plus 2 video slots).
- **Watermark:** position, opacity.
- Rules: logo glow on/off (default off), "big text stays crisp" (halo limit).

**Tests**

| ID      | Level | Test                                                                                              |
| ------- | ----- | ------------------------------------------------------------------------------------------------- |
| F03-T01 | U     | Contrast checker: text on background meets WCAG AA (4.5:1) or shows a warning                     |
| F03-T02 | I     | Uploaded SVG is sanitised (no `<script>`, no external refs, no event handlers)                    |
| F03-T03 | I     | A non-image file renamed `.png` is rejected (magic-byte check)                                    |
| F03-T04 | V     | Brand preview renders the title card with the chosen fonts (font actually loaded, not a fallback) |
| F03-T05 | I     | Editing the brand kit does not change locked or rendered projects (they keep a snapshot)          |
| F03-T06 | U     | Palette must have one background and one text colour; duplicate names are rejected                |

---

## F04: AI provider manager (LLMs) (P0)

**Purpose:** users bring any **supported** model: cloud APIs or local models. Only allowlisted providers and models can be used.

**Step models.** Choose a primary and up to two ordered fallbacks per step, including Style frames, Animation, Sound and Render and QC. Animation, sound planning and quality checks can be configured before their runners ship. Voice uses its own TTS settings and Timing uses alignment.

**Supported providers (allowlist in `packages/ai/registry.ts`)**

| Provider         | Type      | Connection                                                       |
| ---------------- | --------- | ---------------------------------------------------------------- |
| Anthropic Claude | Cloud API | API key                                                          |
| OpenAI           | Cloud API | API key                                                          |
| Google Gemini    | Cloud API | API key                                                          |
| Ollama           | Local     | Base URL (default `http://localhost:11434`)                      |
| LM Studio        | Local     | Base URL (OpenAI-compatible, default `http://localhost:1234/v1`) |

**Variations**

- Add or remove a provider; several keys per provider (for example "personal" and "work").
- **Test connection** button: lists available models, measures latency.
- **Model per pipeline stage:** pitches, research, hooks, beats, script, style frames, animation, sound, render and QC, publishing kit. Each stage has a recommended default; users can override it.
- **Model tiers** shown as badges: _Recommended_, _Supported_, _May give weaker results_ (local models below the size threshold).
- **Fallback chain** per stage: if the primary fails (rate limit or outage), try the next model, and tell the user which one was used.
- Generation settings per stage: temperature, max output tokens (with safe bounds).
- Local models: an "offline mode" badge; no data leaves the machine.

**Connection options**

- **Account sign-in** uses the command-line app installed on the same computer as the Animatrix API and worker. Sign in to [Claude Code](https://code.claude.com/docs/en/setup) with `claude auth login`, [Codex](https://developers.openai.com/codex/cli/) with `codex login`, or [Google Antigravity](https://antigravity.google/docs/install/?tab=cli) with `agy login`. Select **Check sign-ins**, **Connect**, then choose a model for each step. Checking sign-in sends no generation prompt. The model list shows supported choices, and actual access depends on the account.
- The command runs locally and sends the prompt to the provider. Plan limits and any extra usage settings apply. Select **No fallback** to avoid using a paid API key after a limit or outage. Use the host development stack for this workflow. The Docker stack does not include desktop apps or account logins.

- **Use an API key** for Claude, OpenAI or Gemini, or **run models on this computer** with Ollama or LM Studio. Both can be connected at once; each pipeline stage picks its own model, so a local model can write pitches while a cloud model writes the script.
- **Finding local models:** the Animatrix server (which runs on the creator's computer in full mode) asks Ollama (`http://localhost:11434`) and LM Studio (`http://localhost:1234`) what is installed. Embedding models are hidden. Each model gets a tier from its size until the capability check has run. If neither is running, the page says how to start one and offers **Check again**.
- **Honest quality:** each stage shows the tier of the chosen model, and a local model below the size threshold says it may give weaker results.
- Until accounts arrive (M1), everything belongs to one built-in local workspace.

**Local model setup (M2b)**

The recommendations table groups models by memory fit. Compare file size and memory side by side. Select a model name to expand its notes, stage suitability and technical details. Narrow screens move context and licence information into these details.

Use **Check** beside an installed Ollama or LM Studio model to test its output format, long prompts and writing speed. **Run again** repeats the test. The result belongs to that runtime and model. Completion, failure and cancellation appear on AI providers, and the model choices refresh automatically.

- **Hardware check:** the server reads graphics memory (`nvidia-smi`, `rocm-smi`, or `system_profiler` on macOS), RAM and free disk space. Inside Docker, or where the GPU can't be read, a short form asks for the graphics card instead.
- **Recommendations:** a curated list of tested local models, each with download size, memory needed, licence and a quality tier per stage, sorted into _Runs well_ (fits in graphics memory), _Runs slowly_ (spills into RAM) and hidden when too large.
- **Downloads in the app** through Ollama's pull API, with progress, Cancel and resume, after a free-space check. Animatrix never installs system software: if Ollama isn't installed, it links to the official installer for the operating system and offers **Check again**.
- **After a download:** the capability check and a short speed test run automatically, and the result is shown in plain terms ("a full script takes about 4 minutes on this computer").
- Before a local voice job takes the graphics card, the `tts` queue unloads Ollama's models. Render jobs will do the same when they ship.
- In demo mode, local detection, hardware checks and downloads are hidden.

**Rules**

- API keys are encrypted at rest (AES-256-GCM, with a key from the server environment), shown only as `sk-…abcd`, never returned in full, and never logged.
- A model that isn't in the registry can't be selected. Local models are discovered from the provider, then filtered by the capability check.
- **Capability check** (run once per model, then cached): follows a system prompt, returns valid JSON for a schema, handles 8k+ context, finishes within the timeout.

**States:** no providers (setup prompt), testing, connected, invalid key, unreachable (local server not running, with a "How to start Ollama" hint), rate-limited, model removed upstream.

**Tests**

| ID      | Level | Test                                                                                                                                         |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| F04-T01 | C     | Each adapter maps the common `generateText` request to the provider's format (recorded fixtures)                                             |
| F04-T02 | C     | Each adapter's `generateStructured` returns data that passes the Zod schema, or a typed `SchemaError`                                        |
| F04-T03 | C     | Streaming: chunks arrive in order; cancelling aborts the HTTP request                                                                        |
| F04-T04 | U     | Errors are normalised: 401 → `AuthError`, 429 → `RateLimitError` (with retry-after), 5xx/timeout → `ProviderUnavailable`                     |
| F04-T05 | I     | The API never returns a full key; logs contain no key (log scrubber test)                                                                    |
| F04-T06 | I     | Selecting a model that isn't on the allowlist → 422                                                                                          |
| F04-T07 | I     | Fallback chain: primary returns 429 → secondary is used → the job records `modelUsed`                                                        |
| F04-T08 | I     | Ollama unreachable → clear error with a fix hint; the job stays retryable                                                                    |
| F04-T09 | U     | Capability check: a model that returns invalid JSON 2 times out of 3 is marked "May give weaker results"                                     |
| F04-T10 | U     | Token and cost estimate per request, from the registry's prices                                                                              |
| F04-T11 | E     | Add an OpenAI key → Test connection → pick a model for "Script" → generate a pitch                                                           |
| F04-T12 | I     | Rotating the encryption key re-encrypts all stored keys (migration script)                                                                   |
| F04-T13 | U     | Prompt-injection guard: text from sources and uploads is wrapped as data, and the system prompt tells the model to ignore instructions in it |
| F04-T14 | U     | Local discovery: Ollama and LM Studio model lists are parsed, embedding models are hidden, and each model is tiered by its parameter size    |
| F04-T15 | I     | Neither local runtime is running → each reports unreachable with a start hint, and nothing is saved                                          |
| F04-T16 | I     | Demo mode → local detection, hardware and download routes return 404                                                                         |
| F04-T17 | U     | Built. Graphics memory and RAM determine whether a model runs well, runs slowly or stays hidden.                                             |
| F04-T18 | I     | Built. Downloads show progress and support cancellation. Insufficient free space blocks the download before it starts.                       |
| F04-T19 | U     | Built. The Ollama unload helper frees GPU memory; local voice previews call it. Render jobs still need to when that queue ships.             |
| F04-T20 | I     | A sample pitch runs through the `llm` queue and records a usage row with the model actually used and its cost                                |
| F04-T21 | I, E  | Host account detection, keyless connections and model selection. Reject remote access, API credentials and unlisted CLI model names.         |

---

## F05: Voice provider manager (TTS) (P0)

**Purpose:** the same adapter idea for narration.

**Supported providers**

| Provider                                | Type      | Notes                                         |
| --------------------------------------- | --------- | --------------------------------------------- |
| Local Qwen3-TTS (Animatrix TTS service) | Local GPU | Voices, style prompts, seeds                  |
| ElevenLabs                              | Cloud API | Voice library, cloned voices                  |
| OpenAI TTS                              | Cloud API | Preset voices                                 |
| **Own recording**                       | Upload    | No provider needed; cleaned and aligned (F13) |

**Built (M2b).** The **Voice** tab on AI providers holds four sections:

- **Voice providers:** Qwen3-TTS connects to the local voice server (`TTS_URL`, default `http://127.0.0.1:8765`), which starts by itself when it's needed. ElevenLabs and OpenAI TTS take an encrypted API key; a key that fails its test isn't kept.
- **Default voice:** the provider's voices with a 10-second preview each, made with the current speed, style and seed. Previews run on the `tts` queue and are cached per voice and settings. Providers ignore settings they don't support (ElevenLabs has no style; OpenAI has no seed), and the form says so.
- **Local voice (18 December):** reads the graphics card and disk and lists the three parts (the Python environment, Qwen3-TTS 1.7B CustomVoice and Whisper large-v3 turbo) with size, licence and whether each is here. An NVIDIA card with about 6 GB gets **Install**, which builds the environment, downloads only what's missing with a progress bar and time left, and can be cancelled and resumed; anything else is pointed at ElevenLabs or OpenAI. A finished install offers Connect, and Remove deletes only what Animatrix installed. An existing setup is detected and used as it is.
- **Pronunciation:** the workspace dictionary, applied to every synthesis, previews included.
- **Voice profile:** upload a reference clip (WAV, FLAC, MP3 and anything ffmpeg reads). Median pitch (YIN), integrated loudness (BS.1770) and spectral tilt (third-octave bands, 125 Hz to 8 kHz) are stored in the workspace profile for voice QC (F13).

Every adapter converts its output to 48 kHz mono 16-bit WAV with ffmpeg, which the API and worker images include.

**Variations**

- Voice picker with a 10-second preview of each voice.
- Voice settings: speed, base style ("steady, full speaking voice"), seed (for repeatable results).
- **Voice profile reference:** median pitch, loudness and spectral tilt, measured once from a reference clip and used by voice QC (F13).
- Pronunciation dictionary per workspace (word → spoken form).

**Tests**

| ID      | Level | Test                                                                                                                                                                                                                 |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F05-T01 | C     | Each adapter returns 48 kHz mono WAV, whatever the provider's native format. Built. Qwen3-TTS (24 kHz WAV), ElevenLabs and OpenAI TTS (24 kHz PCM) all come out as 48 kHz mono 16-bit WAV, with speed applied.       |
| F05-T02 | I     | Same text + voice + seed on local Qwen → identical audio hash. Built. Checked on the worker with a stand-in service, and against the real Qwen3-TTS service on the RTX 3050: identical hashes.                       |
| F05-T03 | I     | Local TTS service down → a clear error and a "Start TTS service" hint. Built. The test and the voice list say the service isn't running, with a "Start TTS service" hint.                                            |
| F05-T04 | U     | Pronunciation dictionary is applied before synthesis, with whole words only ("pole" never changes "polar"). Built. Whole words only, ignoring case, longest phrase first; "pole" never changes "polar" or "tadpole". |
| F05-T05 | I     | Voice profile is measured from a clip and stored; a clip under 5 s is rejected. Built. Measured from any audio format and stored in the workspace profile; under 5 s or no speech → 422.                             |
| F05-T06 | E     | Preview a voice, set it as the workspace default. Built. Connect Qwen3-TTS, preview a voice with a style, save it as the default; the tab label shows it.                                                            |

---

## F06: Projects and the pipeline board (P0)

**Built (M3a).** Home, Projects and the Topic queue read the projects API instead of browser storage; the Topic queue a browser had saved is imported once, the first time Home loads with an empty queue. A pitch drafted on Home has **Start this video**, which creates a project with that pitch chosen (and takes its topic out of the queue). Each project opens on its own screen at `/projects/<id>`: the 12 steps down the side in three groups (a step picker on phones), and the open step's work beside them. The open step is kept in the address, so finishing it doesn't move the screen on. Projects can be archived or deleted; deleting returns the topic to the queue. Board and timeline views, duplicate, Autopilot and starting a project straight from a typed topic without a pitch remain planned.

**Current frontend:** The Projects list searches titles, filters by status, step or updated month, and sorts by date or title. Select a video to inspect its frame, pipeline position and pending decisions, and **Open project**. Below 1280 px, the preview expands inside the list. Start a video opens the Home composer. Screen tests run these screens on the sample data (`animatrix:studio-source = sample`), so they never write to a developer's database.

**Any kind of video (23 December).** A brief has a genre (Any topic, Science, Technology, History, Business, How-to, Story, Product), a tone (Curious, Documentary, Calm, Funny, Epic, Horror) and a length (Explainer 10–14 min, Mid-length 4–7 min, Brief 1–2 min, or a vertical Short). Home's composer has a menu for each and remembers the last choice in this browser. The genre decides how the video is told, researched and checked; the tone changes the words, the light and the sound, never the facts, the structure or the voice. Genre and tone can be changed from the project's header and apply to the steps run from then on; the length is fixed when the project starts. Projects made before this read as Science, Curious and Explainer, whose prompts are the studio's originals word for word (`packages/ai/src/prompts/golden`).

**Purpose:** one project = one video. The board shows every step, its status and what needs the user.

**Variations**

- Create a project from: a topic queue item, a typed topic, or "Generate pitches".
- **Views:** pipeline board (steps as columns), list view, timeline view.
- **Modes per project:** _Guided_ (stops at every checkpoint) or _Autopilot_ (runs to the next checkpoint the user has marked as required).
- Duplicate a project (copies the settings, not the outputs); archive; delete.
- Topic queue: drag to reorder; status per item.
- Search, filters (status, step, date), sort.

**States:** no projects (a clean empty state with a "Start your first video" call to action), step running (live progress), waiting for you (highlighted), failed (error and retry), done.

**Tests**

| ID      | Level | Test                                                                                                                                           |
| ------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| F06-T01 | U     | Step state machine: only legal transitions are possible (`idle → running → awaiting_review → approved → locked`, `running → failed → running`) |
| F06-T02 | I     | A step can't start until its inputs are approved (for example, no voice before the script is locked)                                           |
| F06-T03 | I     | Autopilot stops at every checkpoint marked required                                                                                            |
| F06-T04 | I     | Duplicate copies settings, not assets or approvals                                                                                             |
| F06-T05 | E     | Board updates live when a job finishes in another tab (SSE)                                                                                    |
| F06-T06 | E     | Topic queue drag-and-drop reorder persists after a refresh; also works with the keyboard                                                       |
| F06-T07 | I     | Pagination and filters return stable, correct pages                                                                                            |
| F06-T08 | U/I   | A brief saved before genres reads as a curious science explainer; genre and tone can change, unknown ones are refused                          |

---

## F07: Checkpoints, locks and versions (P0)

**Built (M3a), for Pitches.** Every draft and every hand edit is a new version (`n`), with who wrote it, the model and the note. **Versions** lists them and restores one as a new version, so nothing is overwritten. **Change the pick** takes an approval back; later steps that used it go stale and keep their drafts. Two approvals of the same draft can't both win: the second gets a plain 409 message. Side-by-side diff, locks in use (script, voice) and comments remain planned.

**Purpose:** the user stays in control. Every AI output is a draft until approved, and every approved artefact is versioned.

**Variations**

- At each checkpoint: **Approve**, **Request changes** (with a note sent to the AI), **Edit by hand**, **Regenerate**, **Pick one of N** (pitches, hooks, titles, thumbnails).
- **Locks:** the script locks at approval; the voice locks at approval. Unlocking asks for confirmation and shows what it invalidates ("12 scenes will re-time, the mix and render will be redone").
- **Versions:** every save is a version; side-by-side **diff** (word-level for text, waveform for audio, frame for images); restore any version.
- **Comments (P1):** threads on a line, beat or frame.

**Tests**

| ID      | Level | Test                                                                                                                  |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------- |
| F07-T01 | I     | Editing a locked artefact returns 409 with the lock reason                                                            |
| F07-T02 | I     | Unlocking the script marks every downstream step "stale", and nothing downstream is deleted                           |
| F07-T03 | U     | Word-level diff is correct for insertions, deletions and moves                                                        |
| F07-T04 | I     | Restoring version 3 creates version 6 (history is never rewritten)                                                    |
| F07-T05 | I     | "Request changes" sends the note plus the current version to the model; the new draft links to its parent             |
| F07-T06 | E     | Approve → lock badge shows; Unlock dialog lists the affected steps                                                    |
| F07-T07 | I     | Two editors approving at the same moment: one wins, the other gets 409 (optimistic concurrency with a version column) |

---

## F08: Topic pitches (step 0) (P0)

**Built (M3a).** Inside a project, **Write pitches** (3 to 10, 5 by default) runs the Pitches stage's model chain as a `step_run` job. The prompt carries the brief, the creator's note when they asked for changes, and earlier video titles to avoid. The pitches form one choice; the selected one shows its journey, surprises and reveal. **Use this pitch** names the video after it and opens Research; **Request changes** sends a note and writes again; **Write again** keeps the old set as an earlier version. Combining pitches, "more like this" and the curiosity score remain planned.

**Same flow as video-studio (16 December).** The pitch prompt is the Playbook's step 0 and section 12, as the topic queue's pitches were written: the hook is the strangest true claim said to "you", the journey has a destination and an on-screen progress device with a surprise roughly every 40 seconds, and each pitch also gives its ending, why it holds viewers and its fact notes. Explainers get 5 to 9 stops (Shorts 3 or 4); a different count is a warning, never a block.

**Purpose:** generate strong video ideas.

**Variations**

- Number of pitches (3–10), niche, "surprise me", topics to avoid (taken automatically from earlier videos).
- Each pitch has: working title, first hook line, the journey (stops on the way), biggest surprises, final reveal, an estimated "curiosity score" with its reasons.
- Actions: shortlist, combine two pitches, "more like this", add to the topic queue.

**Tests**

| ID      | Level | Test                                                                                                        |
| ------- | ----- | ----------------------------------------------------------------------------------------------------------- |
| F08-T01 | C     | Output matches the `Pitch[]` schema for every supported model (fixtures)                                    |
| F08-T02 | U     | Pitches that duplicate an earlier video's topic (embedding similarity > 0.9) are flagged                    |
| F08-T03 | I     | Requesting 5 pitches returns exactly 5; if the model returns 4, one more is generated                       |
| F08-T04 | E     | Generate → shortlist 2 → pick 1 → project created at step 1                                                 |
| F08-T06 | U     | The composer sends the genre, tone and length chosen and remembers them, never the topic or a pasted script |
| F08-T07 | U     | The science prompts are the studio's originals, word for word; no other genre's prompts mention science     |

---

## F09: Research and outline (step 1) (P0)

**Purpose:** correct facts. In a factual genre every fact has a source.

**By genre (23 December).** Science, technology, history, business and general videos need something to read: search, a link, a PDF or **Your notes** (pasted text, quoted and checked like any source). A how-to, a story or a product video can be outlined from its pitch alone; each claim without a source is marked "No source yet", stays unverified and is counted in a warning until the creator checks it.

**Built in M3b.** After choosing a pitch, click **Auto research** to search and draft with the signed-in Claude Code (Sonnet) or Codex (default) account on this computer. The selector starts on Claude Code and remembers your choice in this browser. Both calls use that account’s allowance with no API fallback. Links and PDFs can supplement the search.

For **Draft research**, add up to five article links or three PDFs, optionally enable Gemini API web search, then submit. Gemini search requires Gemini API first in the Research model list and uses a separate request. All Research models can work from supplied text. Each PDF can contain up to 100 pages and 30,000 extracted characters within 2 MB. Scans need OCR first. The source form keeps its inputs while the step stays open. After navigating away, supply sources again for a new run.

The review table shows claims, values, quotations, links or PDF pages, confidence and verification. An AI quote match means at least 85% of consecutive words match in order with matching numbers. Check the interpretation separately. **Edit fact** saves a version, lets you replace the citation with a URL, and clears verification on changes unless you explicitly verify it. Disputed facts remain unverified. The outline totals 10–14 minutes for explainers or 30–60 seconds for Shorts. Approval opens the Hook lab checkpoint.

**Same flow as video-studio (16 December).** As research.md had it, the draft also gives the one-sentence idea, the journey's destination and progress device, and the packaging decided before the script (title options and thumbnail concepts); each act lists its key visuals, and up to 30 facts are drafted. The 10–14 minute length rule is shown under the outline as a note. It no longer fails the draft or refuses an edit: the creator decides, as in the Playbook.

**Variations**

- **Fact table:** claim, value, source URL, source quote, confidence, verified by (AI or user).
- **Sources:** web search (provider-dependent), pasted URLs, uploaded PDFs.
- **Outline:** acts with rough lengths, sized to the target length range.
- Flag a fact as disputed; replace its source; mark it verified by hand.

**Rules**

- A fact without a source can't be used in the script (the linter enforces this).
- Source pages are fetched by the server with SSRF protection (no private IP ranges, size limit, timeout).

**Tests**

| ID      | Level | Test                                                                                                                        |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------------- |
| F09-T01 | U     | Outline lengths add up to within the target range                                                                           |
| F09-T02 | I     | URL fetcher blocks `127.0.0.1`, `10.0.0.0/8`, `169.254.169.254` and redirects to them                                       |
| F09-T03 | I     | PDF upload: text extracted, page numbers kept for citations; scanned PDF gives a clear "no text" message                    |
| F09-T04 | U     | Each claim's source quote must actually appear in the fetched text (fuzzy match ≥ 0.85), or the fact is marked "unverified" |
| F09-T05 | E     | Edit a fact, attach a new source, mark verified                                                                             |
| F09-T06 | U/I/E | Auto research searches and drafts with the selected host account, remembers the choice and bypasses API models              |
| F09-T07 | U/I/E | A story is outlined with no sources and its claims stay unverified; a factual genre asks for a link, a PDF, notes or search |

---

## F10: Hook lab (step 2a) (P0)

**Purpose:** win the first 5 seconds.

**Built in M3c.** After approving Research, select **Go to Hook lab**. Write five openings from the approved pitch and usable facts. Disputed and unverified facts are excluded. Each opening pairs a line with a visual and an estimated time to finish the line. The estimate uses the workspace pace or 150 words per minute. Select a line to preview it with the default voice, or choose a voice on AI providers. **Use this hook** saves the choice for the beat sheet. The optional animatic remains planned.

**Same flow as video-studio (16 December).** As hooks.md had it, each of the five is a whole cold open (the first 20 to 30 seconds, 3 to 6 lines with a visual and job tags each, ending on the title card) with its promise, why it works and its risk. One of each of section 12's types: the paradox, the "you" scenario, the impossible number, the visual demonstration and the question with a wrong obvious answer. Every hook is checked by the script checker (`script_lint`), and the writer revises any with errors (up to two rounds) before they are shown; each row shows when the claim lands, when the title card comes and the checker's count. The chosen hook's lines and promise open the beat sheet and the script exactly as written. This replaces the first build's one-line openings, its "countdown" style and its job failures for openings over 5 seconds or too similar, which the Playbook never had.

**Variations**

- 5 different cold opens, each with its visual idea and the moment its strangest claim lands.
- Hook styles: question, impossible fact, "you" scenario, demonstration, countdown.
- Optional rough 30-second animatic of the top two (P1).
- Read-aloud preview with the chosen voice.

**Tests**

| ID      | Level | Test                                                                                                       |
| ------- | ----- | ---------------------------------------------------------------------------------------------------------- |
| F10-T01 | U     | Each hook is checked by `script_lint` like the script (video 4's Hook A passes; a late claim is HOOK-LATE) |
| F10-T02 | U     | Hooks and beats saved before the full cold opens still read                                                |
| F10-T03 | E     | Pick a hook → its lines become the beat sheet's opening beats                                              |
| F10-T04 | E     | Each hook shows its lines, visuals, checks, why it works and its risk                                      |

---

## F11: Beat sheet (step 2b) (P0)

**Purpose:** design the story and the pictures together before narration is written.

**Built in M3c.** The chosen hook is fixed at the start. Remaining beats share the rest of the approved outline’s duration. Drag a handle or press its up and down arrows to reorder. Open a beat to edit its fields and duration, split it in two, merge it with its successor or mark a surprise. A split keeps the original text in both halves for rewriting. The chart marks surprises at the start of a beat and highlights gaps over 45 seconds, including the ending. **Save beats** writes a version before approval. Save edits before leaving the step.

**Same flow as video-studio (16 December).** As beats.md had it: a visual-language table (one rule per recurring element), the cold open as one beat per line of the chosen hook (fixed), then beats grouped into acts, each with its question, picture, what changes, what the viewer understands, job tags, on-screen text, a ★ for thumbnail-worthy shots and rough seconds. The model's rough times are kept (no rescaling to the outline). Surprise gaps follow the checker: over 45 seconds is a warning and over 60 an error. The estimated length (with the 20-second end screen) is shown against the 10–14 minute rule as a note; neither the length nor the gaps refuse a save or an approval.

**Variations**

- Each beat: the question it raises, the visual metaphor, what changes on screen, what the viewer understands, its job, rough seconds.
- Drag to reorder; split or merge beats; mark a beat as a "surprise".
- Pacing chart: surprises over time, with gaps over 45 s highlighted.

**Tests**

| ID      | Level | Test                                                                                                   |
| ------- | ----- | ------------------------------------------------------------------------------------------------------ |
| F11-T01 | U     | Gap detector warns over 45 s and errors over 60 s without a surprise, including the ending             |
| F11-T02 | U     | The hook's lines open the sheet and stay fixed through moves, splits and merges                        |
| F11-T03 | I/E   | Reorder beats with mouse and keyboard; a sheet saves at any length but not with a changed cold open    |
| F11-T04 | U     | The rhythm follows the genre: a how-to has no surprise gaps, a history counts turns and open questions |

---

## F12: Script editor, linter and spell-check (step 2c) (P0)

**Purpose:** a tight script, written to be heard.

**Built in M3d.** Approve the beat sheet, choose **Go to Script**, add optional writing notes and select **Write script**. The first line keeps the chosen opening. Click a line to edit its narration, visual, job, section, research links and story loops. Each line holds up to 400 characters. Select part of a line or use the whole line for **Listen** with a saved voice or for an AI rewrite. Accept or reject the proposed text, then **Save script** before leaving the step.

**Review checks** jumps to the affected lines. Choose British or American spelling and manage custom terms in **Workspace dictionary and spelling**. Line links to research are optional references.

**Same flow as video-studio (16 December).** The checks are a direct port of video-studio's `tools/script_lint.py` (PLAYBOOK section 12): the same rules, thresholds, severities and messages, with its self-test as the unit test, and the same findings on the real scripts of videos 1 and 4. Errors break a rule and warnings need judgement. As in that flow, the writer gets the checker to 0 errors before showing the script (up to two revision rounds against the linter) and explains any warning it keeps (**Writer's note**). Then the creator approves or edits; **Approve and lock** is never blocked, and the findings are recorded with the approval. **Remove script lock** reopens it. Lines carry job tags (`surprise question answer stakes smile promise payoff`) and act sections, and the script has a **Promise**, as in the Playbook's script format. This replaces the first build's gate (errors blocking approval, a typed reason per warning, a required research link on every line), which the video-studio flow never had.

**Variations**

- Rich editor: each line has an ID, a `Visual:` note and a `Job:` tag; sections; reading-time estimate per line and in total.
- **Linter** (live, as you type), with errors and warnings that link to the line:
  - hook timing, cold open length, gaps between surprises
  - sentence length, lines starting with a year, too many names early
  - numbers spelled as spoken, units, open loops closed
  - every fact used is in the research table
  - length within the workspace's range
- **Spell-check** in the workspace's variant (British or American), with a per-workspace dictionary.
- Read-aloud with the chosen voice for any selection.
- AI actions on a selection: tighten, make more visual, simplify (each produces a diff to accept or reject).

**Tests**

| ID      | Level | Test                                                                                                  |
| ------- | ----- | ----------------------------------------------------------------------------------------------------- |
| F12-T01 | U     | script_lint's self-test: every check fires on its bad sample and none on its good one                 |
| F12-T02 | U     | Lint is deterministic and runs in under 200 ms on a 2,500-word script                                 |
| F12-T03 | U     | British mode flags "color" and "center"; American mode flags "colour" and "centre"                    |
| F12-T04 | U     | Numbers as script_lint counts them: runs, years opening a sentence, big numbers without a comparison  |
| F12-T05 | E     | Approving and locking works with errors and warnings showing; the creator decides (video-studio flow) |
| F12-T06 | E     | Typing updates lint results without lag; clicking a finding scrolls to the line                       |
| F12-T07 | E     | AI "tighten" produces a diff; reject leaves the text unchanged                                        |
| F12-T08 | U     | Line IDs stay stable when lines are inserted above (no re-numbering of approved lines)                |
| F12-T09 | U     | The checks follow the genre and length; science keeps script_lint's rules and messages                |

---

## F13: Voiceover and voice QC (step 3) (P0)

**M4a (foundations) built:** the voice QC rules and tools behind this step, ported from video-studio with their tuned thresholds, run under the Python tools contract (ARCHITECTURE.md section 8.2). F13-T01 to T03 and the ranking part of T04 are unit tested in `services/pipeline-py/tests`. Own recordings use the M4c workflow below.

**Local video-studio mode.** With the original voice tool configured, Qwen uses the same batch generation, GPU Whisper checks, ranking, retries and mastering as the previous video projects. Animatrix generates the paragraph groupings and directions from the locked script and uses a saved voice style when provided. Shorts target 3 words per second and explainers 2.6. The original seed sequence and natural speed apply to narration. Preview settings still apply to previews.

**Own voice (M4c).** After locking the script, choose **Upload** for a complete reading or **Record** for a line-by-line teleprompter. To switch from a draft, open **Create a new version** in Voice. Uploads accept audio-only WAV, FLAC or MP3 at 16 kHz or higher up to 500 MB. Use **Record again** to replace an individual take before submitting. Browser takes stay in memory until submission, so keep the page open. Choose **Process recording** to clean, align and review your reading. Full uploads keep their pauses. Separate takes use the standard gaps between lines and sections. Both paths work without a saved TTS voice.

**AI narration (M4b).** Lock the script and choose **Go to Voice**. Save a default voice under **AI providers → Voice**. **Generate narration** uses five takes per paragraph by default, with two more rounds of three only for paragraphs without a passing take. Cloud voices may charge for every attempt. Consecutive lines in a section are grouped up to 400 characters.

Select a script line and play the master from its start. A is the current take. Pick another take number to load it as B. Compare the recordings, inspect the transcript and checks, then choose **Use this take** or **Regenerate line**. Each operation saves a new version. A replacement changes only its line in the master. The player follows the words and supports keyboard seeking. Review the mastered MP3 and explain any failed checks you keep before **Approve and lock**.

**Purpose:** clean, natural narration that matches the script word for word.

**Variations**

- **AI voice:** N takes per paragraph (default 5), ranked automatically; regenerate one line; pick a take by hand.
- **Own voice:** upload a recording (WAV, FLAC or MP3), or record in the browser line by line with a teleprompter. Then: noise reduction, EQ, compression, de-essing, loudness, split into sentences.
- **Voice QC per take:**
  - transcript matches the script (with a normaliser for numbers and hyphenation)
  - **drawl check:** no word longer than 1.9× the voice's typical time per letter (2.3× on a sentence's last word); no comma pause over 0.65 s
  - **hush check:** the take's pitch, level and tilt stay within limits of the voice profile
  - clipping, noise floor, sample rate
- Player: click or tap the waveform to seek. Drag to preview the time and highlighted word, then release to seek once and resume if already playing. Keyboard focus stays visible. Compare two takes A/B.
- **Lock** the audio once approved.

**Tests**

| ID      | Level | Test                                                                                                                           |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------ |
| F13-T01 | U     | Transcript normaliser: "space-time" = "spacetime"; "28.5" = "twenty-eight and a half"                                          |
| F13-T02 | U     | Drawl check fails a fixture with a 2.2× word, passes a natural take                                                            |
| F13-T03 | U     | Hush check fails a take whose second half sinks 4 semitones and is 1.5 semitones low overall; passes a normal "why…?" question |
| F13-T04 | I     | A word-perfect take ranks above a higher-scoring take with a misread word                                                      |
| F13-T05 | I     | Upload a 12-minute WAV → split into sentences matching the script's line count                                                 |
| F13-T06 | I     | Unsupported upload (video file, 8 kHz audio, over 500 MB) → a clear 422                                                        |
| F13-T07 | V     | Final narration is mastered to the target loudness ±0.5 LU (measured with ffmpeg `ebur128`)                                    |
| F13-T08 | E     | Record 3 lines in the browser, re-record line 2, approve                                                                       |
| F13-T09 | I     | Re-generating one line re-runs alignment only for that line and re-times downstream scenes                                     |
| F13-T10 | E     | Seek before playback, scrub while playing, check one seek per gesture and keyboard focus                                       |

---

## F14: Word alignment and timeline (step 4) (P0)

**Purpose:** narration sets the timing. Every animation is triggered by a word.

**M4d built.** Lock Voice to create the timing map automatically. Use **Go to Timing** to select a line, click a word or seek in the waveform. The controls adjust a boundary by 10 ms without crossing another word. Frame numbers can be viewed at 30 or 60 fps. Add a unique cue name, then click it in the cue sheet to return to that word. Red markers show cue positions on the waveform.

Open **Pauses and holds** to set gaps between lines or sections, or add a hold after the selected line. Blank gaps retain the recording’s spacing. Playback previews those changes without rewriting Voice. **Save timing** creates a version and marks dependent drafts stale. **Download JSON** exports the current map including unsaved changes. Older locked projects can save their first map here. Retakes retain anchors on matching words and discard manual boundaries on changed takes.

**Variations**

- Automatic forced alignment of the locked audio → `timeline.json` (start and end of every sentence and word).
- Timeline view: waveform + words; nudge a word boundary by hand.
- **Cue sheet:** named cues like `s14:doubles`, shown on the timeline, used by scenes and sound effects.
- Gap settings: between lines (default 0.35 s), between sections (0.9 s), extra hold at chosen reveals.

**Tests**

| ID      | Level | Test                                                                                                                |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------------- |
| F14-T01 | U     | Timeline schema validation; words are in order, never overlap, and lie inside their sentence                        |
| F14-T02 | U     | `at("s14", "doubles")` returns the right frame at 30 and 60 fps; an unknown word throws a clear error at build time |
| F14-T03 | I     | Alignment accuracy on a fixture: mean word-boundary error < 40 ms                                                   |
| F14-T04 | I     | Changing a gap setting re-computes all later times; no cue drifts                                                   |

---

## F15: Style frames, model sheets and animatic (step 5) (P1)

**Purpose:** approve the look cheaply before expensive animation.

**Step 5 built.** Open **Style frames** from saved Timing. **Generate style frames** uses its own model chain (inheriting Script settings only while unset) to draw a shared model sheet, then lay out boards against the locked lines and named cues. The first run uses one model request for drawings and one for each group of up to 24 boards, before retries. New sets default to **Mixed by scene**. Neon lab anchors the main explanation and Bright flat illustrates related stories. Both share the same drawings. Select a single treatment to override the mix. Saved brand colours take priority. Existing Studio and Print sets remain readable.

Use **Frames** to review 8–10 key moments, or switch to all boards for a longer reading. Save comments, approve a frame, or mark a commented frame for changes. **Revise** restages marked boards using the existing models. **Generate new set** redraws the models and all boards. The version menu retains earlier sets for the same timing.

**Model sheet** shows both treatments side by side at Fit or 15%, or at a 600 px reference size at 100%. **Animatic** uses the narration clock at 60 fps and offers sound-off review. A 0.7-second circular iris reveals a changed treatment. Review stills show the unobscured board. Landscape is 1280 × 720 and Shorts are 720 × 1280. This is a browser preview. Use **Approve look** when ready for Animation. Resolve marked changes first.

**Variations**

- Generate 8–10 style frames of key moments, using the brand kit.
- **Model sheet:** every recurring model (people, animals, props) drawn once at full quality and shown in both looks, checked at full size and at phone size.
- **Animatic:** rough boards timed to the locked voice, at 720p; "watch with sound off" toggle.
- Comment on a frame; approve or request changes per frame.

**Tests**

| ID      | Level | Test                                                                                                        |
| ------- | ----- | ----------------------------------------------------------------------------------------------------------- |
| F15-T01 | V     | Every style frame renders from real scene code (frame 0 of a full-length composition), not a separate still |
| F15-T02 | V     | Model sheet renders each model at 100 % and at 15 % size                                                    |
| F15-T03 | I     | Animatic length equals the locked narration length (±1 frame)                                               |

---

## F16: Scene builder and preview player (step 6) (P0)

**Purpose:** build and review the animation.

**Variations**

- **Scene library** (Remotion components): title card, counter, map zoom, diagram build, character (shared human rig), comparison, quote, chart, end screen.
- Each scene: props form (generated from its Zod schema), cue bindings ("start fold at `s14:doubles`"), transition in and out.
- **Code mode** (P1): edit a scene's TSX in an embedded editor with type-checking.
- **Preview player:** scrub, play at 0.5×/1×/2×, frame step, loop a range, per-scene low-res preview, safe-area and caption overlays.
- Delivered in batches (intro + act 1, act 2, act 3 + outro) with review per batch.

**Same flow as video-studio (16 December).** Video 4's scenes weren't templates: Claude wrote them as Remotion code, in three batches, each checked and previewed before review. Animatrix does the same. Open **Animation** after approving Style frames and press **Animate batch 1**. The Animation model chain (it needs Claude Code or Codex; API-key models can't write code here) works in the project's own Remotion workspace (`.data/animation/<project>/workspace`) with video-studio's kit (`anim`, the shot player and iris, both looks, the human rig, backdrops, readouts, the layout audit) and video 4's scenes as the reference. It may edit only `src/` and run only `./tools/check`, `./tools/still` (half-size frames it looks at) and `./tools/audit`; Claude Code runs with those permissions and nothing else, Codex in its workspace sandbox. Everything else in the folder is restored after it finishes. The worker then checks the work itself: types, the layout audit over the batch (every 6th frame) and, after up to two revision rounds with the findings, a quarter-size preview with the narration at 60 fps. Every line plays where Timing put it, after the 0.8 s lead-in, with the 1.2 s title card after the cold open and the 20 s end screen. The batches split at the section starts nearest the thirds (one batch for a Short).

Review each batch on its preview: add comments pinned to a moment, then **Request changes** (the animator revises that batch only) or **Approve batch**. The next batch starts from the approved ones, and the step is approved once every batch is. Audit findings are shown, never blocking. A batch can take an hour or more of the account's plan allowance. Not built yet: the props-form scene library, code mode, the player's speed, loop and overlays, per-range re-render (F16-T05) and the static-stretch scan (F16-T04).

**Tests**

| ID      | Level | Test                                                                                                                                                           |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F16-T01 | U     | Each scene's props schema rejects bad props with readable errors                                                                                               |
| F16-T02 | V     | **Layout audit** on every 6th frame: no text overlaps, no text off-frame, readouts fit their plates; the audit itself catches a deliberate overlap (self-test) |
| F16-T03 | V     | Golden-frame snapshots per scene template (pixel diff below threshold)                                                                                         |
| F16-T04 | V     | No static stretch over 4 s (frame-difference scan)                                                                                                             |
| F16-T05 | I     | Re-render only changed frame ranges and splice them in; frame count unchanged                                                                                  |
| F16-T06 | E     | Bind a cue to a word from the timeline; preview jumps to that frame                                                                                            |
| F16-T07 | E     | Player keyboard controls: Space, J/K/L, ←/→ frame step                                                                                                         |
| F16-T08 | U     | Video 4's clock and outputs: 0.8 s lead-in, 1.2 s title card, 20 s end screen, cues within 1 frame, 4K master and 1080p proxy                                  |
| F16-T09 | U     | Lines play after the 0.8 s lead-in, the title card follows the cold open, cues move with them, a 20 s end screen closes                                        |
| F16-T10 | U     | Three batches at the section starts nearest the thirds, contiguous from frame 0 to the end screen; a Short in one                                              |
| F16-T11 | U     | A review changes only batch states and comments, and only of batches with a preview                                                                            |
| F16-T12 | E     | Comment at a moment of the batch preview, then request changes with the comments saved first                                                                   |
| F16-T13 | E     | Approve a batch, then animate the next; the step isn't approved until every batch is                                                                           |
| F16-T14 | E     | The first run explains the batches before animating                                                                                                            |
| F16-T15 | I     | A batch is written in its workspace, revised against the layout audit and rendered as a preview with audio                                                     |

---

## F17: Sound library, licences and mixing (step 7) (P0)

**Purpose:** professional sound that is safe to monetise.

**Built (M6a, 16 December). Same flow as video-studio.** Open **Sound** after approving the animation and press **Design the sound**. The Sound model chain (Claude Code or Codex) works in the project's workspace as video-studio's sound was made: it writes the sound plan (music by act, effects by scene), places sounds from the library on the animation's own words and events, synthesises its own effects (video-studio's synthesis helpers, in a sandbox) and writes the cue sheets; the worker mixes them with video-studio's `mix.py` rules and checks every target, sending misses back for up to two rounds. When the library hasn't got a recording a scene needs, the model shortlists real Pixabay pages (found by web search). Pixabay's pages need a browser, so the creator opens each one, ticks that it isn't "Content ID registered" or AI-generated, downloads it and adds the file (or skips it); new music is checked for vocals and anything with vocals is left out. Review the mix on the approved animation's previews: loudness, true peak, masking, the plan, the credits for the description and comments pinned to moments; **Request changes** or **Approve the mix** (only once every new sound is added or skipped and mixed). The library starts with the creator's video-studio sounds (`import:sounds`: 249 files with their licences, own syntheses and cuts of downloaded recordings). Not built yet: the library page, uploads outside picks, and orphan cleanup.

**Variations**

- **Library:** upload music and SFX, each with source URL, licence type, attribution text, Content ID status, checksum.
- **Licence rules:** allowed (CC0, Pixabay licence, YouTube Audio Library, Sonniss GDC, CC BY with credit); **blocked** (CC BY-NC, BBC non-commercial, unknown).
- **Track analysis:** loudness per second, section changes, ending shape, **vocals detection** (tracks with singing are flagged).
- **Placement:** music regions per act with sync anchors on words; SFX on cues with a level relative to the voice.
- **Mix:** ducking under speech, masking scan, master to −14 LUFS and −1 dBTP at 48 kHz stereo.
- Auto-generated `CREDITS` for the description.

**Tests**

| ID      | Level | Test                                                                                                       |
| ------- | ----- | ---------------------------------------------------------------------------------------------------------- |
| F17-T01 | U     | Licence rules: CC BY-NC is blocked; CC BY requires attribution text                                        |
| F17-T02 | I     | A track can't be placed until its licence is set and allowed                                               |
| F17-T03 | V     | Master: integrated loudness −14 ±0.5 LUFS, true peak ≤ −1 dBTP                                             |
| F17-T04 | U     | Loudness parser treats `nan`/`-inf` blocks as silence (series stay aligned)                                |
| F17-T05 | U     | Short SFX (< 400 ms) are padded for measurement; absurd gain (> +40 dB) aborts with an error               |
| F17-T06 | V     | Masking scan: effects within 6 LU of the voice in < 1 % of speech                                          |
| F17-T07 | I     | Music is never looped; a region longer than its track is rejected                                          |
| F17-T08 | U     | Credits text lists every used track with its attribution, and nothing unused                               |
| F17-T09 | U     | A sound review only skips or restores picks and adds comments; sounds are added through their upload       |
| F17-T10 | I     | The designer synthesises in the sandbox, a missing sound goes back to it, and the mix reaches every target |
| F17-T11 | E     | A new sound needs the page check ticked before its downloaded file can be added                            |
| F17-T12 | E     | Review the mix's numbers and credits, comment at a moment and ask for changes                              |
| F17-T13 | E     | The first run explains where the sounds come from                                                          |

---

## F18: Final render (step 8) (P0)

**Purpose:** a high-quality master file.

**Built.** Approve the mix in Sound and open **Render and QC**. Choose the output size and frame rate, then **Render and check**. Portrait projects retain their orientation. The default is 4K at 60 fps. Progress shows the chunk and measured speed after the first new chunk, with time remaining once the job has advanced. Cancel and run again with the same settings to reuse verified picture chunks. Changes to the sound alone do not require new picture chunks. Download the master or watch the 1080p review copy. Approval stays with the creator.

**Variations**

- Presets: 4K60 (studio default), 4K30, 1080p60, 1080p30, plus a 1080p review proxy.
- GPU rendering (Vulkan) with automatic software fallback.
- **Chunked, resumable** render (default 8 chunks); lossless join; mux with the master audio.
- Estimated time before starting, live progress (fps, ETA), cancel, resume after a crash.

**Tests**

| ID      | Level | Test                                                                                  |
| ------- | ----- | ------------------------------------------------------------------------------------- |
| F18-T01 | I     | Killing the worker mid-render, then resuming, renders only the missing chunks         |
| F18-T02 | V     | Output frame count = timeline length; audio and video stream durations equal          |
| F18-T03 | V     | Chunk joins match independently rendered stills (no dropped or shifted frames)        |
| F18-T04 | I     | GPU failure on a chunk → that chunk is retried on software GL and the run is logged   |
| F18-T05 | V     | Decoded AAC aligns with the approved mix at zero sample offset in the sampled windows |

---

## F19: Automated quality checks (step 8) (P0)

**Purpose:** catch problems before a human watches.

**Built.** The master version includes a quality report. Failed checks need a written override before approval. Select a timed finding to seek the player. The worker tests stream lengths, frame count and dimensions, full decode, loudness, true peak, synchronisation against the mix, chunk boundaries against independent stills, black and frozen spans, layout, word cue bindings, spelling, numbers and offline narration transcription. A skipped transcription or missing dictionary produces a review warning. The audit samples SVG labels every sixth source frame. Drawn lettering, factual context, units and whether motion illustrates the correct word require a human check.

**Checks (each one a pass/warn/fail card with a "jump to frame" link)**

- Every cue lands within 1 frame of its word.
- Narration matches the script word for word (re-transcribed from the final file).
- Loudness and true peak.
- No black or frozen frames.
- No text overflow (layout audit).
- **Number check:** every on-screen number matches the research table, including live readouts sampled at start, middle and end.
- File decodes fully with no errors.
- Spelling of all on-screen text.

**Tests**

| ID      | Level | Test                                                                                                                                 |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------ |
| F19-T01 | V     | Each check has a known-bad fixture video that it fails, and a known-good one it passes                                               |
| F19-T02 | I     | Report is stored and versioned with the render; publishing is blocked while any check fails, unless overridden with a written reason |
| F19-T03 | U     | Number check flags a readout that is right at its start but wrong past its midpoint                                                  |

---

## F20: Publishing kit (step 9) (P0)

**Purpose:** everything needed to upload.

**Built.** Approve the master, then select **Prepare publishing kit**. The model chosen for Publishing kit drafts title options, the opening, chapter names, number substitutions and three original illustrations. The description follows The Numb Neuron template. Review titles and covers at phone size, edit the copy, check the workspace spelling suggestions and review the spoken-number map against the captions. Save changes before approval. The audience zone defaults to the worker’s time zone. The suggested 18:00 slot is an editable-zone evening heuristic. Approving the kit enables a local ZIP download. Direct YouTube upload remains a separate P2 feature.

**Variations**

- **Titles:** 5–10 options with reasoning; character count; truncation preview at mobile width.
- **Description:** from the workspace template (hook line, chapters, credits, subscribe line); house rules applied (for example no AI mentions, no source list).
- **Chapters** from the beat sheet with exact timestamps (first chapter at 0:00, each ≥ 10 s, as YouTube requires).
- **Captions:** `.srt` and `.vtt`, using a reviewed spoken-number map; never break a row straight after a numeral.
- **Thumbnails:** 3 concepts rendered at 1280×720; 1–3 words; previews at phone size and in a fake YouTube grid; bottom-right kept clear for the timestamp.
- Upload-slot suggestion from the audience's time zone.
- Export as a ZIP; **YouTube upload via the API (P2)**, always as a private draft first.

**Tests**

| ID      | Level | Test                                                                                             |
| ------- | ----- | ------------------------------------------------------------------------------------------------ |
| F20-T01 | U     | Chapters are valid for YouTube (start at 0:00, ≥ 3 chapters, each ≥ 10 s)                        |
| F20-T02 | U     | SRT is valid: timings increase, no overlaps, ≤ 42 characters per row, ≤ 2 rows                   |
| F20-T03 | U     | Description rules: banned phrases ("AI-generated" etc.) are flagged when the rule is on          |
| F20-T04 | V     | Thumbnail is exactly 1280×720 and < 2 MB; text is legible at 168×94 (contrast + size check)      |
| F20-T05 | I     | ZIP contains video, captions, description, thumbnail and credits; checksums listed in a manifest |
| F20-T06 | U     | Spell-check of titles, description, captions and thumbnail text in the workspace's variant       |
| F20-T07 | U     | A video about AI may name it in the description, but never as how the video was made             |

---

## F21: Shorts generator (P1)

**Purpose:** 3 vertical Shorts per long video.

**Variations**

- Pick moments (AI suggestions, by surprise score) or choose a time range by hand.
- 1080×1920 re-composed layout (not a crop), burned-in captions, hook in the first second, length ≤ 60 s.
- Same voice; re-written hook line if needed.

**Tests**

| ID      | Level | Test                                                               |
| ------- | ----- | ------------------------------------------------------------------ |
| F21-T01 | V     | Output is 1080×1920 and ≤ 60 s                                     |
| F21-T02 | V     | Captions stay inside the Shorts safe area                          |
| F21-T03 | I     | Batch of 3 renders in parallel within the worker concurrency limit |

---

## F23: Job system and live progress (P0)

**Built (M3a).** Live updates over SSE with replay after a reconnect, idempotent step starts, cancel (the worker drops a result that arrives after a cancel), and a Jobs page listing recent jobs with their project, step, state and duration, filtered by All, Running or Failed. **Progress (16 December):** every running step shows what it's doing ("Checking the layout every sixth frame"), a bar, the percentage and, after the first 5 %, the time left at the pace so far; the Jobs page shows the same phase and percentage. Jobs store `phase` next to `progress`. Countable work reports exact fractions (sources read, takes generated, audit and preview frames); a single long model call advances along an estimate that slows as it nears its phase's end and never claims to be done. Each tick patches the open project in place instead of reloading it. Log tail and retry from the Jobs page remain planned.

**Purpose:** long tasks (generation, voice, alignment, render) run in the background, reliably.

**Variations**

- Queues by kind: `llm`, `tts`, `align`, `render`, `media` (each with its own concurrency; `tts` and `render` share the GPU lock).
- Live progress over **SSE**: stage, percent, ETA, log tail.
- Cancel, retry, retry from a failed step; jobs survive API and worker restarts.
- A **Jobs** page: all running, queued, failed and finished jobs, with filters and logs.

**Tests**

| ID      | Level | Test                                                                                          |
| ------- | ----- | --------------------------------------------------------------------------------------------- |
| F23-T01 | I     | Job is retried with exponential backoff on a transient error, and not on a validation error   |
| F23-T02 | I     | Cancel stops the child process (Python or Remotion) within 5 s and leaves no orphan processes |
| F23-T03 | I     | GPU lock: a TTS job and a render job never run at the same time                               |
| F23-T04 | I     | SSE reconnects with `Last-Event-ID` and receives missed events                                |
| F23-T05 | I     | Idempotency: submitting the same request twice with one idempotency key creates one job       |
| F23-T06 | I     | Worker crash → stalled job detected and re-queued                                             |
| F23-T07 | E     | Progress bar moves smoothly; the ETA appears after the first 5 %                              |
| F23-T08 | U     | Phases only move the bar forward; counted fractions fill their phase's share                  |
| F23-T09 | U     | A long model call creeps towards its phase's end without reaching it                          |

---

## F24: Asset library and storage (P0)

**Library page built (19 December).** Library lists every sound the studio may use (the imported video-studio library, picks and uploads) and everything the studio made: project narrations and masters, Text to speech audio and Animation renders. Each row plays inline (videos open in a player), with its creator, length, licence and the projects whose current mix uses it. Search covers titles, creators and licences; filters pick a type (music, effects, voice, video) and a licence, including "Needs attention" for licences a monetised video can't use, missing credit lines and music with vocals. The row menu downloads, copies the description credit line, opens the source page or the studio page, and removes a sound no mix uses (kept on disk; adding the same file restores it). **Add a sound** uploads music or an effect with its title, creator, page and licence, under the Sound step's rules: a licence that allows monetisation, its credit line when it asks for one, and the Content ID and AI check. The same file is stored once, and the next Sound run measures it. S3 storage, pre-signed uploads and quotas remain planned.

**Purpose:** every file (audio, images, renders, uploads) is stored safely and found easily.

**Variations**

- S3-compatible storage (a local server chosen in M5; S3 or R2 when deployed).
- Upload via **pre-signed URLs**, multipart for large files, with resume.
- Library view: filter by type, project, licence; preview; usage ("used in 3 projects").
- Quotas per workspace; cleanup of orphaned files.

**Tests**

| ID      | Level | Test                                                                         |
| ------- | ----- | ---------------------------------------------------------------------------- |
| F24-T01 | I     | Pre-signed URLs expire (15 min) and are scoped to one key                    |
| F24-T02 | I     | Upload with the wrong content type or over the size limit is rejected        |
| F24-T03 | I     | Orphan cleanup deletes only files no record points to, and only after 7 days |
| F24-T04 | I     | Over quota → 413 with the current usage                                      |

---

## F25: Notifications (P1)

**Variations:** in-app (bell + toasts), email, browser push; per event type (checkpoint ready, job failed, render done); quiet hours.

**Built (20 December): in-app and desktop alerts.** When a job ends, the worker stores a notification for the workspace: a step ready for review, the render finished, a standalone animation or speech ready, or a step, animation or speech failed (with the failure's message). Progress, starts and the creator's own actions never notify. Each is stored once per kind and job, so a repeated event adds nothing. The bell in the header lists the latest 30, newest first, with a mark for its kind (amber waiting for you, green done, the red key for a failure) and a blue dot while unread. Opening one marks it read and goes to the step's review, the animation or the speech; **Mark all read** clears the rest. A new one also pops up as a toast with **Review** or **Open**. **Settings › Notifications** chooses which kinds pop up, turns on desktop alerts (shown while Animatrix is open in a background tab) and sets quiet hours, which hold desktop alerts and send one summary when they end. Pop-ups in the app still show. These choices are kept in this browser. Email and push with the app closed need accounts and are still planned.

**Tests**

| ID      | Level | Test                                                                               |
| ------- | ----- | ---------------------------------------------------------------------------------- |
| F25-T01 | I     | Render done → one in-app notification and one email (if enabled), never duplicates |
| F25-T02 | U     | Quiet hours delay email and push but not in-app                                    |
| F25-T03 | E     | The bell lists the latest, opens one at its review and marks all read              |

---

## F26: Usage and cost tracking (P1)

**Variations:** tokens and cost per request, per step, per project and per provider; GPU minutes; monthly budget with a warning at 80 % and a hard stop at 100 % (optional).

**Tests**

| ID      | Level | Test                                                                      |
| ------- | ----- | ------------------------------------------------------------------------- |
| F26-T01 | U     | Cost uses the registry price for the model actually used (after fallback) |
| F26-T02 | I     | Budget hard stop blocks new LLM jobs and lets running jobs finish         |
| F26-T03 | E     | Usage chart totals match the sum of the rows                              |

---

## F27: Demo mode (P0)

**Purpose:** a public deployment recruiters can use without a GPU or API keys.

**Variations**

- "Try the demo" button: a sandbox workspace seeded with a real finished project.
- Every step works in the UI, but jobs **replay recorded runs** (real outputs, real progress timing).
- Sandbox is reset every hour; write actions are allowed within it, but nothing leaves the sandbox.

**Tests**

| ID      | Level | Test                                                                      |
| ------- | ----- | ------------------------------------------------------------------------- |
| F27-T01 | I     | In demo mode no provider adapter is ever called (adapter spy)             |
| F27-T02 | I     | Demo sessions can't read or change real workspaces                        |
| F27-T03 | E     | Full demo walkthrough from pitches to publishing kit completes in < 3 min |

---

## F28: App shell: settings, themes, shortcuts, accessibility (P0)

**Home frontend:** Home is one column: the composer, then Waiting for you, In production and the first three topics of Up next. Topic and script drafts are separate and held in memory across in-app navigation, including from the topic queue. The composer remembers each mode’s selection and scroll position. Script mode estimates narration time from whitespace-separated words at 150 words per minute until workspace pacing is available. The estimate does not block submission. Format is a menu in the composer’s option row. Choosing a queued topic (on Home or on Topic queue) switches to Topic, focuses the composer and offers undo on replacement. Topic queue holds the full queue: add a title and optional hook, edit a topic, or remove it and use Undo to restore its position. Drag the frame with a mouse or touch, or use the arrow buttons: the row lifts and follows the pointer, the rows it passes slide aside, the video numbers update as it moves, and on release it glides into place while the new order saves. Escape cancels a drag. Frames open project previews. Each frame shows the project’s status colour, current step and position in the 13-step pipeline. On narrow screens, swipe or use the reel controls. Inside a preview, use the previous and next buttons or the left and right arrow keys to compare projects, and undo a decision from the project’s recent activity. A review opened from a preview has a Back to preview action. Sample reviews show title and thumbnail options, Shorts scripts or a sound cue sheet. Decisions and queue order are stored in this browser. Waiting for you lists each pending action with the project and date, and offers undo for the latest decision. Script reviews include estimated narration times and cue sheets show timestamps. These previews do not run jobs, publish content or generate media. **Draft pitches** sends the topic (3–500 characters) and format to the configured Pitches model. Home requests three ideas and displays each returned title, hook, journey, surprises and reveal. The latest job stays available during in-app navigation. **Add to Topic queue** saves only the selected title and hook in this browser. Project creation and research remain separate steps. **Break into lines** splits a pasted script locally at sentence and line boundaries without calling a provider.

**Variations**

- **Command palette** (Ctrl/Cmd+K): navigate, run actions, switch workspace.
- Dark and light themes, plus "system"; reduced-motion support.
- Keyboard shortcuts for every main action, listed under `?`.
- Responsive: full editing on desktop; review and approve on tablet and phone.
- Toasts with **undo** for destructive actions.
- Polished motion: page transitions, skeleton loaders, optimistic updates.

**Tests**

| ID      | Level | Test                                                                            |
| ------- | ----- | ------------------------------------------------------------------------------- |
| F28-T01 | E     | axe-core: 0 serious or critical issues on every page                            |
| F28-T02 | E     | Every page is usable by keyboard only (focus visible, focus trapped in dialogs) |
| F28-T03 | E     | `prefers-reduced-motion` turns off non-essential animation                      |
| F28-T04 | E     | No horizontal scroll at 375 px width; approve flow works on a phone             |
| F28-T05 | E     | Lighthouse: performance ≥ 90, accessibility 100 on the dashboard                |
| F28-T06 | E     | Delete → toast → Undo restores the item                                         |
| F28-T07 | E     | Direct visits to /assets and /assets/ both open the library                     |

---

## F29: Admin, health and observability (P1)

**Variations:** `/health` and `/ready` endpoints; structured logs (pino) with request IDs; OpenTelemetry traces across API → queue → worker → Python tool; queue dashboard (Bull Board, admin only); error tracking (Sentry).

**Tests**

| ID      | Level | Test                                                                 |
| ------- | ----- | -------------------------------------------------------------------- |
| F29-T01 | I     | `/ready` fails when Postgres or Redis is down                        |
| F29-T02 | I     | Request ID appears in the API log, the job record and the worker log |
| F29-T03 | I     | Admin routes need the admin role                                     |

---

## F30: Standalone animation (P1)

**Built (18 December).** The Animation page in the sidebar makes an animation without a project. The creator writes a script, picks a length (15 s to 2 min in one click, or any whole number of seconds from 5 to 300), a shape (landscape 16:9 or portrait 9:16) and a tone, and presses **Generate**. The script can be about anything. There's no narration, so the script's sentences share the length by word count, with a short breath between them, and each word gets an estimated time. The animator therefore times motion to words with `W`, `L` and `LE` exactly as in step 6, and a voice can be laid over it later. Generation uses the Animation step's model (Claude Code or Codex), kit, reference, sandbox and checks: the type check and layout audit, up to two revision rounds, then a quarter-size preview. **Render** makes the whole clip at 1080p or 4K with the final encoder settings, for download. Generating again takes an optional note on what to change; a changed script, length, shape or tone tells the animator to rework the scenes. One job runs per animation at a time, and Cancel stops it within about 2 s. Jobs lists these runs by the animation's title.

**Purpose:** quick animations from a script alone, at the studio's quality bar, without the full pipeline.

**Tests**

| ID      | Level | Test                                                                                                   |
| ------- | ----- | ------------------------------------------------------------------------------------------------------ |
| F30-T01 | U     | Sentences share the length by word count; every word is timed inside its line; one batch covers it all |
| F30-T02 | I     | A coding agent must be chosen for Animation; one job per animation; edits mark the preview out of date |
| F30-T03 | I     | Generate writes the scenes and a 540 × 960 preview; a 1080p render is 1080 × 1920 with an audio track  |
| F30-T04 | E     | Write a script, pick a length and a shape, generate, render in 4K, download, and generate again        |

---

## F31: Standalone text to speech (P1)

**Built (18 December).** The Text to speech page in the sidebar voices text without a project, with the workspace's default voice and pronunciation dictionary (AI providers → Voice). The creator pastes text, chooses a pace (explainer, about 156 words a minute, or Shorts, about 180) and how many takes to make per paragraph (1, 2, 3 or 5), and presses **Generate**. It runs step 3's own narration job, which now takes its lines from either a project's locked script or standalone text. Every paragraph of up to 400 characters gets its takes, which are checked for accuracy, pace and drawl. The best take is kept, failed paragraphs are redone up to three rounds, and the master is built at the narration level with every word aligned. On local Qwen with video-studio's voice pipeline, the native batch runs instead. The page plays the master, lists each sentence with its start time (click to play from there) and any check warnings, and redoes one line on its own. It downloads WAV or MP3. Editing the text marks the audio out of date until it's generated again. One job runs per speech at a time on the `tts` queue, holding the GPU lock, and Cancel stops it within about 2 s.

**Purpose:** narration for anything (an Animation clip, a Short, a voice-over) at the studio's voice quality, without the full pipeline.

**Tests**

| ID      | Level | Test                                                                                                    |
| ------- | ----- | ------------------------------------------------------------------------------------------------------- |
| F31-T01 | I     | A saved default voice is required; the dictionary goes with the job; one job per speech                 |
| F31-T02 | I     | The narration job voices standalone text with takes and checks, then redoes one line, reusing the other |
| F31-T03 | I     | The master is served as WAV or MP3; edited text marks the audio out of date                             |
| F31-T04 | E     | Paste text, choose the pace and takes, generate, play from a line, redo a flagged line and download     |

---

## Cross-cutting tests (every feature)

| ID    | Level | Test                                                                                                                                          |
| ----- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| X-T01 | I     | **Authorisation matrix:** every route is called as owner, editor, viewer, another user and signed out; results match the policy table         |
| X-T02 | I     | **Validation:** every route rejects bad input with 422 and field-level errors (Zod)                                                           |
| X-T03 | I     | **Rate limits** on auth, generation and upload routes                                                                                         |
| X-T04 | U     | **Shared schemas:** the frontend and backend use the same Zod schemas from `packages/shared`                                                  |
| X-T05 | E     | **Error states:** for each page, a forced API failure shows a friendly error with retry, never a blank screen                                 |
| X-T06 | I     | **Security headers** (CSP, HSTS, X-Content-Type-Options, frame-ancestors) on every response                                                   |
| X-T07 | I     | **Dependency audit** and **secret scan** run in CI and fail the build on high-severity issues                                                 |
| X-T08 | V     | **Golden-path pipeline test:** a 30-second fixture project runs from script to final render in CI (CPU, 360p, recorded LLM outputs, mock TTS) |

**Coverage targets:** 90 % lines for `packages/*` (pure logic), 80 % for `apps/api` and `apps/worker`, plus every P0 user flow covered by at least one Playwright test.
