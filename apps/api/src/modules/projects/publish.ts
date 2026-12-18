import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Response } from "express";
import {
  publishingSchema,
  publishingFiles,
  renderSchema,
  soundSchema,
  timelineSchema,
} from "@animatrix/shared";
import { HttpError } from "../../errors";
import type { ProjectRow } from "./views";

export function kitFor(row: ProjectRow, content: unknown) {
  const step = (kind: string) => row.steps.find((s) => s.kind === kind);
  const version = (kind: string) => step(kind)?.artefacts[0]?.currentVersion;
  const kit = publishingSchema.parse(content);
  if (step("render")?.state !== "approved" || kit.renderId !== version("render")?.id)
    throw HttpError.conflict("Prepare the kit from the current approved master.");
  const report = renderSchema.parse(version("render")?.content);
  const timing = timelineSchema.parse(version("timeline")?.content);
  const sound = soundSchema.parse(version("sound")?.content);
  const output = publishingFiles(kit, timing, report.frames / report.fps, sound.used);
  return { kit, report, ...output };
}

export async function streamKit(res: Response, input: object) {
  const child = spawn("python3", [fileURLToPath(new URL("./kit.py", import.meta.url))], {
    stdio: ["pipe", "pipe", "ignore"],
  });
  const done = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            HttpError.unavailable(
              "Could not create the file. Check Python, Pillow and DejaVu Sans.",
            ),
          ),
    );
  });
  child.stdin.on("error", () => undefined);
  res.once("close", () => {
    if (child.exitCode === null) child.kill();
  });
  child.stdout.pipe(res, { end: false });
  child.stdin.end(JSON.stringify(input));
  await done;
  res.end();
}
