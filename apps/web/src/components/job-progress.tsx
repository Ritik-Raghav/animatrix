import { useEffect, useState } from "react";

const minutes = (s: number) =>
  s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;

/** Time left from the pace so far, once the job is 5 % in (F23-T07). */
function Remaining({ since, progress }: { since: string; progress: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);
  if (progress < 5 || progress >= 100) return null;
  const elapsed = Math.max(0, (now - Date.parse(since)) / 1000);
  const left = (elapsed * (100 - progress)) / progress;
  return <> About {left < 90 ? minutes(left) : `${Math.round(left / 60)} min`} left.</>;
}

/** A running job's bar: what it's doing, how far along, and the time left. */
export function JobProgress({
  label,
  progress,
  phase,
  since,
  note,
}: {
  label: string;
  progress: number;
  phase: string | null;
  since: string;
  note?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <p className="text-14">{phase ?? "Waiting for the worker"}</p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-valuetext={`${progress}%: ${phase ?? "starting"}`}
        className="h-1 overflow-hidden rounded-mark bg-rule"
      >
        <div
          className="h-full origin-left bg-blue motion-safe:transition-transform duration-(--dur-base) ease-out"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      </div>
      <p className="text-13 tabular-nums text-text-2">
        {progress}% done.
        <Remaining since={since} progress={progress} />
        {note && ` ${note}`}
      </p>
    </div>
  );
}
