import { LocalStorage } from "@animatrix/shared/storage";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  stylePlan,
  studioPalette,
  timelineSchema,
  recordingUploadSchema,
  hooksContentSchema,
  openingBeats,
  projectPageSchema,
  projectViewSchema,
  studioSchema,
  type LlmJobData,
  type NarrationJob,
  type ProjectView,
  type StepKind,
} from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { memoryEventBus } from "../src/modules/projects/events";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current";
const PITCHES = [
  {
    title: "The Sun Shouldn't Be Shining",
    hook: "By ordinary physics, the Sun shouldn't shine.",
    journey: ["Too cold to fuse", "Quantum tunnelling", "A slow burn"],
    surprises: ["Protons cheat"],
    reveal: "The Sun shines because particles borrow their way through walls.",
  },
  {
    title: "Why the Sun Is So Slow",
    hook: "Light made today in the Sun's core leaves it in 100,000 years.",
    journey: ["The core", "The random walk", "The surface"],
    surprises: ["Photons get lost"],
    reveal: "Sunlight is ancient by the time it escapes.",
  },
];

describe("projects, steps and the topic queue against real Postgres (M3a)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let bus: ReturnType<typeof memoryEventBus>;
  const enqueued: LlmJobData[] = [];
  const voices: NarrationJob[] = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
  });

  beforeEach(async () => {
    await db.topicQueueItem.deleteMany();
    await db.project.deleteMany();
    await db.job.deleteMany();
    await db.stageModelSetting.deleteMany();
    await db.providerCredential.deleteMany();
    enqueued.length = 0;
    bus = memoryEventBus();
  });

  const app = (storage?: LocalStorage) =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      projects: {
        ...(storage ? { storage } : {}),
        db,
        events: bus,
        enqueueVoice: (job) => {
          voices.push(job);
          return Promise.resolve();
        },
        heartbeatMs: 50,
        enqueue: (data) => {
          enqueued.push(data);
          return Promise.resolve();
        },
      },
    });

  async function create(server: ReturnType<typeof app>, body: object) {
    const res = await request(server).post(`${W}/projects`).send(body);
    expect(res.status).toBe(201);
    return projectViewSchema.parse(res.body);
  }

  const titles = (body: unknown) =>
    (body as { queue: { title: string }[] }).queue.map((t) => t.title);
  const step = (p: ProjectView, kind: StepKind) => p.steps.find((s) => s.kind === kind)!;

  it("F06-T07: pages the Projects list with filters, order and the menus' months and steps", async () => {
    const server = app();
    const make = (title: string, day: string, waiting: boolean) =>
      db.project.create({
        data: {
          workspaceId: LOCAL_WORKSPACE.id,
          title,
          slug: title.toLowerCase().replace(/\W+/g, "-"),
          updatedAt: new Date(`${day}T10:00:00Z`),
          steps: { create: [{ kind: "pitches", state: waiting ? "awaiting_review" : "approved" }, { kind: "research", state: "ready" }] }, // prettier-ignore
        },
      });
    await make("Absolute zero", "2026-11-20", false);
    await make("Black holes", "2026-12-02", true);
    await make("Comets", "2026-12-10", false);
    await db.project.create({ data: { workspaceId: LOCAL_WORKSPACE.id, title: "Archived", slug: "archived", status: "archived" } }); // prettier-ignore
    const get = async (q: string) =>
      projectPageSchema.parse((await request(server).get(`${W}/projects?${q}`).expect(200)).body);

    const first = await get("pageSize=2");
    expect(first.projects.map((p) => p.title)).toEqual(["Comets", "Black holes"]);
    expect(first).toMatchObject({ total: 3, all: 3, months: ["2026-12", "2026-11"] });
    expect(first.steps).toEqual(["pitches", "research"]);
    expect((await get("pageSize=2&page=2")).projects.map((p) => p.title)).toEqual(["Absolute zero"]); // prettier-ignore
    expect((await get("status=waiting")).projects.map((p) => p.title)).toEqual(["Black holes"]);
    expect((await get("step=research&sort=title")).projects.map((p) => p.title)).toEqual(["Absolute zero", "Comets"]); // prettier-ignore
    expect((await get("month=2026-11")).total).toBe(1);
    expect((await get("q=HOLE")).projects.map((p) => p.title)).toEqual(["Black holes"]);
    expect((await get("sort=oldest")).projects[0]!.title).toBe("Absolute zero");
    await request(server).get(`${W}/projects?month=december`).expect(422);
  });

  it("F19-T02: rendering needs approved sound and an override for failures, F20-T05: export requires kit approval", async () => {
    const dir = await mkdtemp(join(tmpdir(), "master-"));
    try {
      const store = new LocalStorage(dir),
        server = app(store);
      const p = await create(server, { topic: "Starlight", format: "short" });
      const base = W + "/projects/" + p.id;
      const route = base + "/steps/render";
      const r = step(p, "render");
      await request(server)
        .post(route + "/run")
        .send({ version: r.version })
        .expect(409);
      const save = async (
        kind: "scenes" | "mix" | "render" | "timeline" | "publish_kit",
        content: object,
      ) => {
        const artefact = await db.artefact.create({
          data: {
            kind,
            stepId: step(p, kind === "mix" ? "sound" : kind === "publish_kit" ? "publish" : kind)
              .id,
          },
        });
        const v = await db.artefactVersion.create({
          data: { artefactId: artefact.id, n: 1, content, createdBy: "ai" },
        });
        await db.artefact.update({ where: { id: artefact.id }, data: { currentVersionId: v.id } });
        return v.id;
      };
      const animationId = await save("scenes", {}),
        timingId = await save("timeline", {
          total: 1,
          lines: [
            {
              id: "s01",
              lineId: randomUUID(),
              start: 0,
              duration: 1,
              sourceStart: 0,
              section: "Opening",
              text: "Hello",
              words: [],
            },
          ],
          edits: { buildId: randomUUID() },
          cues: [],
        }),
        wav = "sound/" + p.id + "/r1/final_mix.wav";
      await store.put(wav, "mix");
      const soundId = await save("mix", {
        animationId,
        timingId,
        stage: "mix",
        plan: "",
        picks: [],
        cues: { sfx: null, music: null },
        used: [],
        mix: {
          wav,
          preview: null,
          lufs: -14,
          tp: -1,
          duration: 1,
          masking: { sfxClosePct: 0 },
          warnings: [],
        },
        comments: [],
        summary: "",
        revision: 1,
      });
      await db.step.updateMany({
        where: { projectId: p.id, kind: { in: ["scenes", "sound"] } },
        data: { state: "approved" },
      });
      await db.step.update({ where: { id: r.id }, data: { state: "ready" } });
      const queued = await request(server)
        .post(route + "/run")
        .send({ version: r.version })
        .expect(202);
      const jobId = String(queued.body.jobId);
      expect(enqueued.at(-1)).toMatchObject({ step: "render", preset: "4k60" });
      expect((await db.job.findUniqueOrThrow({ where: { id: jobId } })).queue).toBe("render");
      const id = await save("render", {
        jobId,
        soundId,
        animationId,
        timingId,
        preset: "4k60",
        width: 2160,
        height: 3840,
        fps: 60,
        frames: 60,
        bytes: 100,
        chunks: 8,
        reused: 0,
        software: [],
        checks: [{ name: "Layout", status: "fail", detail: "Overlap", frame: 2 }],
        override: null,
      });
      await store.put("render/" + p.id + "/" + jobId + "/master.mp4", "012345");
      const { version } = await db.step.update({
        where: { id: r.id },
        data: { state: "awaiting_review" },
      });
      await request(server)
        .get(base + "/render/media/master.mp4")
        .set("Range", "bytes=1-3")
        .expect(206);
      await request(server)
        .post(route + "/versions")
        .send({ version, content: {} })
        .expect(409);
      await request(server)
        .post(route + "/approve")
        .send({ version })
        .expect(409);
      await request(server)
        .post(route + "/approve")
        .send({ version, reasons: { override: "Reviewed overlap" } })
        .expect(200);
      expect((await db.artefactVersion.findUniqueOrThrow({ where: { id } })).content).toMatchObject(
        { override: "Reviewed overlap" },
      );
      const cover = {
        words: "Big star",
        sky: "#223344",
        accent: "#ffdd22",
        shapes: Array(3).fill({ kind: "oval", fill: "#ff7733", points: [10, 40, 450, 450] }),
      };
      const kitId = await save("publish_kit", {
        titles: Array(5).fill({ title: "Solar energy", reason: "Short" }),
        intro: "What powers the sun?",
        hashtags: "#science",
        chapters: [],
        numbers: [],
        thumbnails: Array(3).fill(cover),
        renderId: id,
        titleIndex: 0,
        thumbnailIndex: 0,
        idea: "",
        subscribe: "Subscribe",
        zone: "Asia/Kolkata",
      });
      const pub = await db.step.update({
        where: { id: step(p, "publish").id },
        data: { state: "awaiting_review" },
      });
      const url = base + "/publish/kit.zip?v=" + kitId;
      await request(server).get(url).expect(409);
      await request(server)
        .post(base + "/steps/publish/approve")
        .send({ version: pub.version, choice: 0 })
        .expect(200);
      const zip = await request(server)
        .get(url)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      execFileSync(
        "python3",
        [
          "-c",
          `import io,sys,zipfile,hashlib,json
from PIL import Image
z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))
manifest=json.loads(z.read("manifest.json"))["sha256"]
assert set(manifest)==set(z.namelist())-{"manifest.json"}
assert all(hashlib.sha256(z.read(k)).hexdigest()==v for k,v in manifest.items())
assert z.read("master.mp4")==b"012345"
assert z.read("description.txt") and z.read("captions.en.srt") and "credits.txt" in manifest
thumb=z.read("thumbnail.jpg")
assert len(thumb)<2000000 and Image.open(io.BytesIO(thumb)).size==(1280,720)`,
        ],
        { input: zip.body },
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it("F13-T06: validate recording bytes and queue a locked script without TTS", async () => {
    const dir = await mkdtemp(join(tmpdir(), "voice-upload-"));
    try {
      const server = app(new LocalStorage(dir));
      const p = await create(server, { topic: "Solar heat", format: "short" });
      const base = W + "/projects/" + p.id;
      const upload = (bytes: Buffer) =>
        request(server)
          .post(base + "/voice/recordings")
          .type("audio/wav")
          .send(bytes);
      const wav = (rate: number) =>
        execFileSync("ffmpeg", [
          "-v",
          "error",
          "-f",
          "lavfi",
          "-i",
          "sine=d=1:r=" + rate,
          "-f",
          "wav",
          "pipe:1",
        ]);
      await upload(wav(48000)).expect(409);
      await db.step.updateMany({
        where: { projectId: p.id, kind: { in: ["pitches", "research", "beats", "hooks"] } },
        data: { state: "approved" },
      });
      await db.step.update({ where: { id: step(p, "script").id }, data: { state: "locked" } });
      const script = await db.artefact.create({
        data: { kind: "script", stepId: step(p, "script").id },
      });
      const source = await db.artefactVersion.create({
        data: { artefactId: script.id, createdBy: "user", n: 1, content: {} },
      });
      await db.artefact.update({ where: { id: script.id }, data: { currentVersionId: source.id } });
      await db.step.update({ where: { id: step(p, "voice").id }, data: { state: "ready" } });
      await upload(Buffer.from("bad")).expect(422);
      await upload(wav(8000)).expect(422);
      const uploaded = await upload(wav(48000)).expect(201);
      const submit = (id: string) =>
        request(server)
          .post(base + "/steps/voice/run")
          .send({ version: 0, narration: { mode: "recording", recordingIds: [id] } });
      await submit(randomUUID()).expect(422);
      await submit(recordingUploadSchema.parse(uploaded.body).recordingId).expect(202);
      expect(voices.at(-1)?.voice.provider).toBe("recording");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("F13-T09: use the saved voice, protect files from client edits and require explicit overrides", async () => {
    const server = app();
    const p = await create(server, { topic: "Heat from the Sun", format: "short" });
    const voice = {
      providerId: randomUUID(),
      provider: "qwenLocal",
      voiceName: "Ryan",
      voiceId: "ryan",
      settings: { speed: 1, style: "", seed: 7000 },
    };
    await db.workspace.update({
      where: { id: LOCAL_WORKSPACE.id },
      data: { profile: { voice, pronunciations: [{ word: "Kola", spoken: "Ko-la" }] } },
    });
    const path = W + "/projects/" + p.id + "/steps/voice";
    await request(server)
      .post(path + "/run")
      .send({ version: 0 })
      .expect(409);
    await db.step.updateMany({
      where: { projectId: p.id, kind: { in: ["pitches", "research", "beats", "hooks"] } },
      data: { state: "approved" },
    });
    await db.step.update({ where: { id: step(p, "script").id }, data: { state: "locked" } });
    const script = await db.artefact.create({
      data: { kind: "script", stepId: step(p, "script").id },
    });
    const source = await db.artefactVersion.create({
      data: { artefactId: script.id, createdBy: "user", n: 1, content: {} },
    });
    await db.artefact.update({ where: { id: script.id }, data: { currentVersionId: source.id } });
    const stepId = step(p, "voice").id;
    await db.step.update({ where: { id: stepId }, data: { state: "ready" } });
    await request(server)
      .post(path + "/run")
      .send({ version: 0 })
      .expect(202);
    const job = voices.at(-1)!;
    expect(job).toMatchObject({
      stepId,
      voice,
      request: { mode: "generate", takes: 5 },
      pronunciations: [{ word: "Kola", spoken: "Ko-la" }],
    });
    const art = await db.artefact.create({ data: { kind: "voice", stepId } });
    const id = randomUUID(),
      take = randomUUID();
    const content = {
      voice,
      scriptId: source.id,
      buildId: job.jobId,
      pronunciations: [],
      peaks: [],
      duration: 1,
      ref: { f0Hz: 120, levelDb: -20, tiltDb: -9 },
      lines: [
        {
          id,
          start: 0,
          duration: 1,
          warnings: ["Low voice"],
          words: [{ w: "Sun", s: 0.1, e: 0.8 }],
        },
      ],
      tracks: [
        {
          lineIds: [id],
          replacement: false,
          selected: take,
          takes: [
            {
              id: take,
              seed: 1,
              transcript: "Sun",
              wer: 0,
              mismatch: [],
              duration: 1,
              wordsPerSec: 2,
              pitchSemitonesSd: 1,
              longestPause: 0,
              score: 1,
              drawl: { maxStretchMid: 1, maxStretchEnd: 1, issues: [] },
              effort: { f0Hz: 120, tailF0Hz: 120, levelDb: -20, tiltDb: -9, issues: [] },
              lineIssues: [],
              health: { peakDbfs: -1, noiseFloorDbfs: -70, sampleRate: 24000, issues: [] },
              pass: true,
            },
          ],
        },
      ],
    };
    const version = await db.artefactVersion.create({
      data: { artefactId: art.id, createdBy: "ai", n: 1, content },
    });
    await db.artefact.update({ where: { id: art.id }, data: { currentVersionId: version.id } });
    await db.job.update({ where: { id: job.jobId }, data: { state: "succeeded" } });
    await db.step.update({ where: { id: stepId }, data: { state: "awaiting_review", version: 3 } });
    await request(server)
      .post(path + "/versions")
      .send({ version: 3, content })
      .expect(409);
    await request(server)
      .post(path + "/approve")
      .send({ version: 3 })
      .expect(422);
    const result = await request(server)
      .post(path + "/approve")
      .send({ version: 3, reasons: { [id]: "Intentional falling tone" } })
      .expect(200);
    const locked = projectViewSchema.parse(result.body);
    expect(step(locked, "voice").state).toBe("locked");
    const timing = step(locked, "timeline");
    expect(timing.state).toBe("approved");
    expect(step(locked, "styleframes").state).toBe("ready");
    const { edits } = timelineSchema.parse(timing.current!.content);
    const timingPath = W + "/projects/" + p.id + "/steps/timeline/versions";
    const change = {
      ...edits,
      cues: [{ lineId: id, name: "Sunrise", index: 0 }],
      holds: { [id]: 0.5 },
    };
    await request(server)
      .post(timingPath)
      .send({
        version: timing.version,
        content: { ...change, nudges: [{ lineId: id, index: 0, s: 0, e: 2 }] },
      })
      .expect(422);
    const saved = await request(server)
      .post(timingPath)
      .send({ version: timing.version, content: change })
      .expect(201);
    const timeline = timelineSchema.parse(
      step(projectViewSchema.parse(saved.body), "timeline").current!.content,
    );
    expect(timeline.total).toBe(1.5);
    expect(timeline.cues[0]?.time).toBe(0.1);
    const after = projectViewSchema.parse(saved.body);
    const frames = step(after, "styleframes");
    const boardPath = W + "/projects/" + p.id + "/steps/styleframes";
    const book = {
      timingId: step(after, "timeline").current!.id,
      look: "studio",
      direction: "Solar layers",
      colours: studioPalette,
      models: [
        {
          name: "Star",
          layers: Array.from({ length: 3 }, () => ({
            colour: "accent",
            stroke: 0,
            d: "M5 5L90 10L25 40Z",
          })),
        },
      ],
      boards: stylePlan(timeline).map(({ start, lineId, keyframe }) => ({
        start,
        lineId,
        keyframe,
        comment: "Zoom",
        review: "changes",
        motion: "push",
        label: "",
        title: "Solar core",
        objects: [{ model: 0, x: 50, y: 50, size: 70, angle: 0 }],
      })),
    };
    const framesArt = await db.artefact.create({
      data: { kind: "styleframes", stepId: frames.id },
    });
    const draft = await db.artefactVersion.create({
      data: { artefactId: framesArt.id, n: 1, createdBy: "ai", content: book },
    });
    await db.artefact.update({ where: { id: framesArt.id }, data: { currentVersionId: draft.id } });
    await db.step.update({ where: { id: frames.id }, data: { state: "awaiting_review" } });
    await request(server)
      .post(boardPath + "/approve")
      .send({ version: frames.version })
      .expect(409);
    await request(server)
      .post(boardPath + "/versions")
      .send({ version: frames.version, content: { ...book, timingId: randomUUID() } })
      .expect(409);
    book.boards.forEach((b) => {
      b.review = "approved";
    });
    await request(server)
      .post(boardPath + "/versions")
      .send({ version: frames.version, content: book })
      .expect(201);
    await request(server)
      .post(boardPath + "/approve")
      .send({ version: frames.version + 1 })
      .expect(200);
    await request(server)
      .post(timingPath)
      .send({ version: timing.version, content: change })
      .expect(409);
    await request(server)
      .post(path + "/run")
      .send({ version: 4 })
      .expect(409);
    await db.workspace.update({ where: { id: LOCAL_WORKSPACE.id }, data: { profile: {} } });
  });
  async function pitchesModel() {
    const provider = await db.providerCredential.create({
      data: { workspaceId: LOCAL_WORKSPACE.id, kind: "llm", provider: "ollama", label: "Ollama" },
    });
    await db.stageModelSetting.create({
      data: {
        workspaceId: LOCAL_WORKSPACE.id,
        stage: "pitches",
        providerCredentialId: provider.id,
        model: "granite4.2:3b",
        fallbackOrder: 0,
      },
    });
  }

  /** What the worker does when it finishes: a draft version, and the step waits for review. */
  async function draft(p: ProjectView) {
    const s = step(p, "pitches");
    const artefact = await db.artefact.create({ data: { stepId: s.id, kind: "pitches" } });
    const v = await db.artefactVersion.create({
      data: { artefactId: artefact.id, n: 1, content: { pitches: PITCHES }, createdBy: "ai" },
    });
    await db.artefact.update({ where: { id: artefact.id }, data: { currentVersionId: v.id } });
    await db.step.update({
      where: { id: s.id },
      data: { state: "awaiting_review", version: { increment: 1 } },
    });
    return projectViewSchema.parse(
      (await request(app()).get(`${W}/projects/${p.id}`).expect(200)).body,
    );
  }

  it("F12-T05: approval is the creator's call with findings showing, and the lock stops edits", async () => {
    const server = app();
    const p = await create(server, { topic: "Solar heat", format: "short" });
    await db.step.updateMany({
      where: { projectId: p.id, kind: { in: ["pitches", "research", "hooks", "beats"] } },
      data: { state: "approved" },
    });
    const research = await db.artefact.create({
      data: { stepId: step(p, "research").id, kind: "research" },
    });
    const v = await db.artefactVersion.create({
      data: {
        artefactId: research.id,
        n: 1,
        createdBy: "ai",
        content: {
          facts: [
            {
              claim: "Heat",
              value: "",
              quote: "The sun is hot",
              confidence: "high",
              disputed: false,
              verifiedBy: "user",
              source: "https://example.org",
            },
          ],
          acts: [
            { title: "One", summary: "Heat", seconds: 20 },
            { title: "Two", summary: "Light", seconds: 20 },
          ],
          warnings: [],
        },
      },
    });
    await db.artefact.update({ where: { id: research.id }, data: { currentVersionId: v.id } });
    await db.step.update({
      where: { id: step(p, "script").id },
      data: { state: "awaiting_review" },
    });
    const path = `${W}/projects/${p.id}/steps/script`;
    const first = {
      id: randomUUID(),
      text: "Why is it hot?",
      section: "Hook",
      visual: "Sun",
      job: "Ask",
      facts: [1],
      transition: false,
      surprise: true,
      opens: "",
      closes: "",
    };
    const body = { ...first, id: randomUUID(), section: "Heat", text: "It is 2." };
    const content = { researchVersion: v.id, lines: [first, body] };
    await request(server)
      .post(path + "/versions")
      .send({ version: 0, content })
      .expect(201);
    // As in the video-studio flow, the checks never block approval: this two-line script
    // breaks the length rule and more, and still locks, with its findings recorded.
    const locked = await request(server)
      .post(path + "/approve")
      .send({ version: 1 })
      .expect(200);
    const review = (
      step(projectViewSchema.parse(locked.body), "script").current?.content as {
        review: { findings: { code: string; severity: string }[] };
      }
    ).review;
    expect(review.findings).toContainEqual(
      expect.objectContaining({ code: "TOO-SHORT", severity: "error" }),
    );
    expect(step(projectViewSchema.parse(locked.body), "script").state).toBe("locked");
    const at = step(projectViewSchema.parse(locked.body), "script").version;
    await request(server)
      .post(path + "/versions")
      .send({ version: at, content })
      .expect(409);
    await request(server)
      .post(path + "/unlock")
      .send({ version: at })
      .expect(200);
    await request(server)
      .post(path + "/versions")
      .send({ version: at + 1, content })
      .expect(201);
  });
  it("F11-T03: the beat sheet saves at any length, and its cold open stays the chosen hook", async () => {
    const server = app();
    const p = await create(server, { topic: "Solar heat", format: "explainer" });
    await db.step.updateMany({
      where: { projectId: p.id, kind: { in: ["pitches", "research", "hooks"] } },
      data: { state: "approved" },
    });
    const hook = {
      type: "paradox",
      promise: "The Sun shouldn't shine.",
      lines: [
        { text: "The Sun shouldn't be shining.", visual: "The Sun", jobs: ["surprise"] },
        { text: "So why is it?", visual: "Zoom, then the title card", jobs: ["question"] },
      ],
      why: "",
      risk: "",
    };
    const hooks = await db.artefact.create({
      data: { stepId: step(p, "hooks").id, kind: "hooks" },
    });
    const chosen = await db.artefactVersion.create({
      data: {
        artefactId: hooks.id,
        n: 1,
        createdBy: "ai",
        choice: 0,
        content: { hooks: [hook], wpm: 152 },
      },
    });
    await db.artefact.update({ where: { id: hooks.id }, data: { currentVersionId: chosen.id } });
    await db.step.update({
      where: { id: step(p, "beats").id },
      data: { state: "awaiting_review" },
    });
    const opening = openingBeats(
      hooksContentSchema.parse({ hooks: [hook], wpm: 152 }).hooks[0]!,
      152,
    );
    const beat = {
      act: "The core",
      question: "How hot?",
      visual: "A thermometer",
      change: "It climbs",
      takeaway: "Very hot",
      jobs: ["surprise"],
      seconds: 10,
      onScreen: "",
      hero: false,
    };
    const path = `${W}/projects/${p.id}/steps/beats/versions`;
    // Far shorter than 10 minutes: shown on the sheet, never a reason to refuse the edit.
    await request(server)
      .post(path)
      .send({ version: 0, content: { beats: [...opening, beat, beat] } })
      .expect(201);
    const changed = [{ ...opening[0]!, line: "Something else." }, ...opening.slice(1), beat];
    await request(server)
      .post(path)
      .send({ version: 1, content: { beats: changed } })
      .expect(409);
  });

  it("F06-T03: creates a project with every step, the first one ready", async () => {
    const server = app();
    const p = await create(server, { topic: "Why the Sun shines", format: "explainer" });
    expect(p).toMatchObject({
      title: "Why the Sun shines",
      slug: "why-the-sun-shines",
      currentStep: "pitches",
      brief: { topic: "Why the Sun shines", hook: "", format: "explainer" },
    });
    expect(p.steps).toHaveLength(12);
    expect(step(p, "pitches")).toMatchObject({ state: "ready", runnable: true, current: null });
    expect(step(p, "research")).toMatchObject({ state: "blocked", runnable: true });
    const again = await create(server, { topic: "Why the Sun shines" });
    expect(again.slug).toBe("why-the-sun-shines-2");
    expect(bus.events).toContainEqual({ type: "project", projectId: p.id });
  });

  it("F06-T08: a project keeps its genre, tone and length; genre and tone can change", async () => {
    const server = app();
    const old = await create(server, { topic: "Why is the sky dark?" });
    expect(old.brief).toMatchObject({ genre: "science", tone: "curious", length: "full" });
    const p = await create(server, {
      topic: "Why managed databases cost so much",
      genre: "technology",
      tone: "horror",
      length: "brief",
    });
    expect(p.brief).toMatchObject({ genre: "technology", tone: "horror", length: "brief" });
    const patch = (body: object) => request(server).patch(`${W}/projects/${p.id}`).send(body);
    const changed = projectViewSchema.parse((await patch({ direction: { tone: "funny" } })).body);
    expect(changed.brief).toEqual({ ...p.brief, tone: "funny" });
    expect(changed.title).toBe(p.title);
    expect((await patch({ direction: { tone: "angry" } })).status).toBe(422);
  });

  it("starts the Pitches step only with a model, once per idempotency key", async () => {
    const server = app();
    const p = await create(server, { topic: "Absolute zero" });
    const s = step(p, "pitches");
    const none = await request(server)
      .post(`${W}/projects/${p.id}/steps/pitches/run`)
      .send({ version: s.version });
    expect(none.status).toBe(409);
    expect(none.body.detail).toBe("Choose a model for Pitches on AI providers first.");

    await pitchesModel();
    const first = await request(server)
      .post(`${W}/projects/${p.id}/steps/pitches/run`)
      .set("Idempotency-Key", "run-1")
      .send({ version: s.version, count: 4 })
      .expect(202);
    const repeat = await request(server)
      .post(`${W}/projects/${p.id}/steps/pitches/run`)
      .set("Idempotency-Key", "run-1")
      .send({ version: s.version, count: 4 })
      .expect(202);
    expect(repeat.body.jobId).toBe(first.body.jobId);
    expect(enqueued).toEqual([
      {
        kind: "step_run",
        jobId: first.body.jobId,
        workspaceId: LOCAL_WORKSPACE.id,
        projectId: p.id,
        stepId: s.id,
        step: "pitches",
        count: 4,
      },
    ]);
    expect(step(first.body.project as ProjectView, "pitches").state).toBe("queued");
    // Research has no model assigned in this workspace.
    const research = await request(server)
      .post(`${W}/projects/${p.id}/steps/research/run`)
      .send({ version: 0 });
    expect(research.status).toBe(409);
    expect(research.body.detail).toMatch(/Choose a model/);
  });

  it.each(["claudeCode", "codex"])(
    "F09-T06: only host requests can select %s without a stage model",
    async (autoProvider) => {
      const server = app();
      const p = await create(server, { topic: "Solar fusion", pitch: PITCHES[0] });
      const path = `${W}/projects/${p.id}/steps/research/run`;
      const research = { search: true, autoProvider, urls: [], pdfs: [] };
      const body = { version: step(p, "research").version, research };
      await request(server).post(path).set("Origin", "https://example.org").send(body).expect(404);
      await request(server).post(path).send(body).expect(409);
      await db.providerCredential.create({
        data: {
          workspaceId: LOCAL_WORKSPACE.id,
          kind: "llm",
          provider: autoProvider,
          label: autoProvider,
        },
      });
      await request(server).post(path).send(body).expect(202);
      expect(enqueued).toMatchObject([{ step: "research", allowCli: true, research }]);
    },
  );
  it("F07-T07: two approvals of the same draft can't both win", async () => {
    const server = app();
    const p = await draft(await create(server, { topic: "Light never ages" }));
    const version = step(p, "pitches").version;
    const results = await Promise.all(
      [0, 1].map((choice) =>
        request(server)
          .post(`${W}/projects/${p.id}/steps/pitches/approve`)
          .send({ version, choice }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const stale = await request(server)
      .post(`${W}/projects/${p.id}/steps/pitches/approve`)
      .send({ version, choice: 0 });
    expect(stale.status).toBe(409);
  });

  it("F08: picking a pitch names the video, opens research and shows on Home", async () => {
    const server = app();
    const p = await draft(await create(server, { topic: "The Sun" }));
    const s = step(p, "pitches");
    await request(server)
      .post(`${W}/projects/${p.id}/steps/pitches/approve`)
      .send({ version: s.version })
      .expect(422);
    const approved = projectViewSchema.parse(
      (
        await request(server)
          .post(`${W}/projects/${p.id}/steps/pitches/approve`)
          .send({ version: s.version, choice: 1 })
          .expect(200)
      ).body,
    );
    expect(approved.title).toBe("Why the Sun Is So Slow");
    expect(step(approved, "pitches")).toMatchObject({ state: "approved", current: { choice: 1 } });
    expect(step(approved, "research").state).toBe("ready");
    expect(approved.currentStep).toBe("research");

    const studio = studioSchema.parse((await request(server).get(`${W}/studio`).expect(200)).body);
    expect(studio.activity[0]).toMatchObject({
      projectId: p.id,
      text: "Pitch chosen: Why the Sun Is So Slow",
    });

    // Undo: the pick is taken back and research waits again.
    const reopened = projectViewSchema.parse(
      (
        await request(server)
          .post(`${W}/projects/${p.id}/steps/pitches/reopen`)
          .send({ version: step(approved, "pitches").version })
          .expect(200)
      ).body,
    );
    expect(step(reopened, "pitches")).toMatchObject({
      state: "awaiting_review",
      current: { choice: null, approvedAt: null },
    });
    expect(step(reopened, "research").state).toBe("blocked");
  });

  it("F07: a hand edit is a new version, and an old one can be restored", async () => {
    const server = app();
    const p = await draft(await create(server, { topic: "The Moon" }));
    const edited = PITCHES.map((x, i) => (i === 0 ? { ...x, title: "The Moon Is Leaving" } : x));
    const bad = await request(server)
      .post(`${W}/projects/${p.id}/steps/pitches/versions`)
      .send({ version: step(p, "pitches").version, content: { pitches: [] } });
    expect(bad.status).toBe(422);
    const v2 = projectViewSchema.parse(
      (
        await request(server)
          .post(`${W}/projects/${p.id}/steps/pitches/versions`)
          .send({ version: step(p, "pitches").version, content: { pitches: edited } })
          .expect(201)
      ).body,
    );
    expect(step(v2, "pitches")).toMatchObject({
      versionCount: 2,
      current: { n: 2, createdBy: "user", note: "Edited by hand" },
    });
    const v3 = projectViewSchema.parse(
      (
        await request(server)
          .post(`${W}/projects/${p.id}/steps/pitches/versions/1/restore`)
          .send({ version: step(v2, "pitches").version })
          .expect(201)
      ).body,
    );
    expect(step(v3, "pitches").current).toMatchObject({
      n: 3,
      note: "Restored version 1",
      content: { pitches: PITCHES },
    });
    const versions = await request(server)
      .get(`${W}/projects/${p.id}/steps/pitches/versions`)
      .expect(200);
    expect((versions.body as { versions: { n: number }[] }).versions.map((v) => v.n)).toEqual([
      3, 2, 1,
    ]);
  });

  it("starts from a pitch chosen on Home, and a deleted project returns its topic", async () => {
    const dir = await mkdtemp(join(tmpdir(), "animatrix-delete-"));
    const store = new LocalStorage(dir);
    const server = app(store);
    const added = await request(server)
      .post(`${W}/topic-queue`)
      .send({ title: "Absolute zero", hook: "The coldest place is on Earth." })
      .expect(201);
    const p = await create(server, {
      topic: "Absolute zero",
      topicItemId: added.body.id,
      pitch: PITCHES[0],
    });
    expect(p.title).toBe(PITCHES[0]!.title);
    expect(step(p, "pitches")).toMatchObject({
      state: "approved",
      current: { createdBy: "user", choice: 0 },
    });
    expect(step(p, "research").state).toBe("ready");
    expect((await request(server).get(`${W}/topic-queue`).expect(200)).body.queue).toEqual([]);
    await request(server)
      .post(`${W}/projects`)
      .send({ topic: "Absolute zero", topicItemId: added.body.id })
      .expect(409);

    // Deleting is permanent: the rows and every file the project made go, shared files stay.
    await store.put(`voice/${p.id}/b1/narration.wav`, "0123456789");
    await store.put(`render/${p.id}/j1/master.mp4`, "01234");
    await store.put(`animation/${p.id}/workspace/src/Root.tsx`, "x");
    await store.put("library/sound/pad.mp3", "shared");
    await store.put("voice/other-project/narration.wav", "keep");
    const researchStep = await db.step.findFirstOrThrow({ where: { projectId: p.id, kind: "research" } }); // prettier-ignore
    await db.job.create({ data: { id: randomUUID(), stepId: researchStep.id, queue: "llm", kind: "research", state: "succeeded" } }); // prettier-ignore
    const deleted = await request(server).delete(`${W}/projects/${p.id}`).expect(200);
    expect(deleted.body).toEqual({ freedBytes: 16 });
    await request(server).get(`${W}/projects/${p.id}`).expect(404);
    expect(await db.project.count({ where: { id: p.id } })).toBe(0);
    expect(await db.step.count({ where: { projectId: p.id } })).toBe(0);
    expect(await db.job.count({ where: { kind: "research", stepId: null } })).toBe(1);
    for (const root of ["voice", "render", "animation"])
      expect(await store.exists(`${root}/${p.id}`)).toBe(false);
    expect(await store.exists("library/sound/pad.mp3")).toBe(true);
    expect(await store.exists("voice/other-project/narration.wav")).toBe(true);
    expect(titles((await request(server).get(`${W}/topic-queue`).expect(200)).body)).toEqual([
      "Absolute zero",
    ]);
    await rm(dir, { recursive: true, force: true });
  });

  it("F06-T06: keeps the topic queue in order, with inserts and edits", async () => {
    const server = app();
    for (const title of ["A", "B", "C"])
      await request(server).post(`${W}/topic-queue`).send({ title }).expect(201);
    const restored = await request(server)
      .post(`${W}/topic-queue`)
      .send({ title: "Back", hook: "", index: 1 })
      .expect(201);
    expect(titles(restored.body)).toEqual(["A", "Back", "B", "C"]);
    const queue = (restored.body as { queue: { id: string }[] }).queue;
    const reversed = [...queue].reverse().map((t) => t.id);
    const ordered = await request(server)
      .put(`${W}/topic-queue/order`)
      .send({ ids: reversed })
      .expect(200);
    expect(titles(ordered.body)).toEqual(["C", "B", "Back", "A"]);
    await request(server)
      .put(`${W}/topic-queue/order`)
      .send({ ids: reversed.slice(1) })
      .expect(409);
    const edited = await request(server)
      .patch(`${W}/topic-queue/${queue[0]!.id}`)
      .send({ title: "A2", hook: "First line" })
      .expect(200);
    expect(edited.body.queue).toContainEqual(
      expect.objectContaining({ title: "A2", hook: "First line" }),
    );
  });

  it("F23: streams events over SSE and lists jobs with their project", async () => {
    const server = app();
    await pitchesModel();
    const listener = server.listen(0);
    const port = (listener.address() as AddressInfo).port;
    try {
      const controller = new AbortController();
      const res = await fetch(`http://127.0.0.1:${port}${W}/events`, { signal: controller.signal });
      expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
      const reader = res.body!.getReader();
      const p = await create(server, { topic: "Streaming" });
      let text = "";
      while (!text.includes(p.id))
        text += new TextDecoder().decode((await reader.read()).value as Uint8Array);
      expect(text).toMatch(
        new RegExp(`id: \\d+\\ndata: \\{"type":"project","projectId":"${p.id}"\\}`),
      );
      controller.abort();

      await request(server)
        .post(`${W}/projects/${p.id}/steps/pitches/run`)
        .send({ version: step(p, "pitches").version })
        .expect(202);
      const jobs = await request(server).get("/api/v1/jobs").expect(200);
      expect(jobs.body.jobs[0]).toMatchObject({
        queue: "llm",
        kind: "step_run",
        state: "queued",
        project: { id: p.id, title: "Streaming" },
        step: "pitches",
      });
    } finally {
      listener.close();
    }
  });
});
