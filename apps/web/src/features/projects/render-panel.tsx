import { useRef, useState } from "react";
import { Download, Check, AlertTriangle, CircleX, Film } from "lucide-react";
import {
  animationSchema,
  renderPresetSchema,
  renderSchema,
  renderSpecification,
  soundSchema,
  type RenderPreset,
  type RenderReport,
} from "@animatrix/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { Notice } from "../providers/components/notice";
import type { StoryProps } from "./story-panel";

const names = {
  "4k60": "4K at 60 fps",
  "4k30": "4K at 30 fps",
  "1080p60": "1080p at 60 fps",
  "1080p30": "1080p at 30 fps",
};
const stamp = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const status = { pass: "Passed", warn: "Review", fail: "Failed" };

function Review({ project, step, action, report }: StoryProps & { report: RenderReport }) {
  const player = useRef<HTMLVideoElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState(false);
  const failed = report.checks.filter((c) => c.status === "fail").length;
  const pending = report.checks.filter((c) => c.status !== "pass").length;
  const approved = step.state === "approved";
  const base = "/api/v1/workspaces/current/projects/" + project.id + "/render/media/";
  const media = (name: string) => base + name + ".mp4?v=" + report.jobId;
  function jump(frame: number) {
    const v = player.current;
    if (!v) return;
    v.pause();
    v.currentTime = frame / report.fps;
    v.focus();
    v.scrollIntoView({ block: "nearest" });
  }
  return (
    <section aria-label="Final review" className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium text-16">{names[report.preset]} master</h3>
          <p className="text-13 text-text-2 tabular-nums">
            {report.width} × {report.height}, {stamp(report.frames / report.fps)},{" "}
            {report.frames.toLocaleString("en-GB")} frames, {(report.bytes / 1e6).toFixed(1)} MB
          </p>
        </div>
        <Button asChild size="sm">
          <a href={media("master") + "&download=1"} download>
            <Download aria-hidden />
            Download master
          </a>
        </Button>
      </div>
      <video
        ref={player}
        className="max-h-[52vh] w-full bg-stage"
        controls
        playsInline
        preload="metadata"
        aria-label="Review copy"
        onError={() => setError(true)}
        src={media("proxy")}
      />
      {error && (
        <Notice tone="error">
          The review copy could not be played. Download the master to check it.
        </Notice>
      )}
      <div className="flex flex-wrap justify-between gap-2 text-13 text-text-2">
        <span>
          {report.chunks} chunks, {report.reused} reused
          {report.software.length > 0 && ". Software render on " + report.software.join(", ")}
        </span>
        <a className="text-blue hover:underline" href={media("proxy") + "&download=1"} download>
          Download 1080p review copy
        </a>
      </div>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-3">
          <h3 className="text-16 font-medium">Quality checks</h3>
          <span className="text-13 text-text-2">
            {report.checks.length - pending} passed, {pending - failed} to review, {failed} failed
          </span>
        </div>
        <ul>
          {[...report.checks]
            .sort(
              (a, b) =>
                ["fail", "warn", "pass"].indexOf(a.status) -
                ["fail", "warn", "pass"].indexOf(b.status),
            )
            .map((c) => {
              const Icon =
                c.status === "pass" ? Check : c.status === "warn" ? AlertTriangle : CircleX;
              return (
                <li
                  key={c.name}
                  className="grid min-w-0 items-baseline gap-1 border-b border-rule py-3 sm:grid-cols-[6rem_1fr_auto] sm:gap-3"
                >
                  <span
                    className={cn(
                      "flex items-center gap-2 text-13",
                      c.status === "fail" ? "text-red" : "text-text-2",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                    {status[c.status]}
                  </span>
                  <div className="min-w-0">
                    <strong className="font-medium">{c.name}</strong>
                    <p className="mt-1 text-13 text-text-2 wrap-anywhere">{c.detail}</p>
                  </div>
                  {c.frame !== null && (
                    <button
                      className="min-h-9 justify-self-start text-blue text-13 hover:underline"
                      onClick={() => jump(c.frame!)}
                    >
                      Go to {stamp(c.frame / report.fps)} (frame {c.frame})
                    </button>
                  )}
                </li>
              );
            })}
        </ul>
      </div>
      {approved && report.override && (
        <p>
          Approval note
          <br />
          {report.override}
        </p>
      )}
      {!approved && failed > 0 && (
        <label className="grid gap-2">
          Reason for approving with failed checks
          <textarea
            className={field}
            value={reason}
            maxLength={200}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      )}
      {approved ? (
        <div className="flex flex-wrap gap-3 items-center">
          <span>Master approved</span>
          <Button
            loading={action.isPending}
            onClick={() =>
              action.mutate({ kind: "render", action: "reopen", body: { version: step.version } })
            }
          >
            Return to review
          </Button>
        </div>
      ) : (
        step.state === "awaiting_review" && (
          <div>
            <Button
              variant="primary"
              loading={action.isPending}
              disabled={failed > 0 && !reason.trim()}
              onClick={() =>
                action.mutate({
                  kind: "render",
                  action: "approve",
                  body: {
                    version: step.version,
                    ...(failed ? { reasons: { override: reason.trim() } } : {}),
                  },
                })
              }
            >
              Approve master
            </Button>
          </div>
        )
      )}
    </section>
  );
}

export function RenderPanel(props: StoryProps) {
  const { project, step, action, onOpen } = props;
  const report = renderSchema.safeParse(step.current?.content).data;
  const [preset, setPreset] = useState<RenderPreset>(report?.preset ?? "4k60");
  const sound = project.steps.find((s) => s.kind === "sound");
  const mix = soundSchema.safeParse(sound?.current?.content).data?.mix;
  const animation = animationSchema.safeParse(
    project.steps.find((s) => s.kind === "scenes")?.current?.content,
  ).data;
  if (!animation || sound?.state !== "approved" || !mix)
    return (
      <Notice action={<Button onClick={() => onOpen("sound")}>Open Sound</Button>}>
        Approve the final mix before rendering.
      </Notice>
    );
  const spec = renderSpecification(preset, animation.totalFrames, project.brief.format === "short");
  return (
    <div className="grid min-w-0 gap-6 text-14">
      {report && step.state !== "stale" && <Review {...props} report={report} />}
      {step.state !== "approved" && (
        <section className="grid gap-4 border-y border-rule py-5" aria-label="Render settings">
          <div>
            <h3 className="text-16 font-medium">
              {report ? "Render another version" : "Render the final video"}
            </h3>
            <p className="mt-1 max-w-[62ch] text-text-2">
              Use the approved animation and mix. Completed chunks are saved so you can cancel and
              resume later.
            </p>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-3 tabular-nums">
            {[
              ["Picture", spec.width + " × " + spec.height],
              ["Duration", stamp(spec.frames / spec.fps)],
              ["Mix", mix.lufs.toFixed(1) + " LUFS"],
              ["Format", "H.264 and AAC"],
            ].map(([title, value]) => (
              <div key={title}>
                <dt className="text-13 text-text-2">{title}</dt>
                <dd className="mt-1 font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3 items-end">
            <label className="grid min-w-0 gap-1 text-13">
              Output
              <select
                className={cn(field, "w-auto py-1")}
                value={preset}
                onChange={(e) => setPreset(renderPresetSchema.parse(e.target.value))}
              >
                {renderPresetSchema.options.map((k) => (
                  <option key={k} value={k}>
                    {names[k]}
                  </option>
                ))}
              </select>
            </label>
            <Button
              icon={<Film />}
              variant={report ? "secondary" : "primary"}
              loading={action.isPending}
              onClick={() =>
                action.mutate({
                  kind: "render",
                  action: "run",
                  body: { version: step.version, preset },
                })
              }
            >
              {step.state === "failed"
                ? "Retry render"
                : report
                  ? "Render again"
                  : "Render and check"}
            </Button>
          </div>
          <p className="text-13 text-text-2">
            Includes a 1080p review copy. Time remaining appears after the first 5%.
          </p>
        </section>
      )}
    </div>
  );
}
