import type { HardwareView } from "@animatrix/shared";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useSaveHardware } from "../api";
import { formatMb } from "../format";
import { Notice } from "./notice";

const MEMORY_OPTIONS = [0, 4, 6, 8, 12, 16, 24, 32, 48] as const;

function facts(hw: HardwareView) {
  const gpu = hw.gpu;
  return [
    {
      label: "Graphics card",
      value: gpu ? gpu.name : hw.source === "manual" ? "None" : "Not detected",
    },
    {
      label: gpu?.unified ? "Memory for models" : "Graphics memory",
      value: gpu ? `${formatMb(gpu.vramMb)}${gpu.unified ? " shared" : ""}` : "—",
    },
    { label: "RAM", value: hw.ramMb > 0 ? formatMb(hw.ramMb) : "—" },
    {
      label: "Free for models",
      value: hw.freeDiskMb !== null ? formatMb(hw.freeDiskMb) : "—",
    },
  ];
}

/**
 * What Animatrix read from this computer, as four facts, with a way to correct them. When the
 * graphics card can't be read (inside Docker, for example) the form shows straight away (F04).
 */
export function HardwareLine({ hardware }: { hardware: HardwareView }) {
  const [editing, setEditing] = useState(false);
  const save = useSaveHardware();
  const ids = { memory: useId(), shared: useId(), heading: useId() };
  const [memory, setMemory] = useState(() =>
    String(Math.round((hardware.gpu?.vramMb ?? 0) / 1024)),
  );
  const [shared, setShared] = useState(hardware.gpu?.unified ?? false);
  const unknown = hardware.source === "none";
  const open = editing || unknown;

  function submit() {
    save.mutate(
      { vramGb: Number(memory), unified: shared },
      {
        onSuccess: () => setEditing(false),
        onError: (err) => toast.error("That wasn't saved", { description: err.message }),
      },
    );
  }

  return (
    <section aria-labelledby={ids.heading} className="grid gap-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={ids.heading} className="text-16 font-semibold">
          Hardware
          {hardware.source === "manual" && (
            <span className="ml-2 text-13 font-normal text-text-2">as you set it</span>
          )}
        </h2>
        {!open && (
          <Button
            variant="ghost"
            size="sm"
            className="text-text pointer-coarse:h-11"
            onClick={() => setEditing(true)}
          >
            Change
          </Button>
        )}
      </div>
      <dl className="grid grid-cols-2 border-y border-rule sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
        {facts(hardware).map((f, i) => (
          <div
            key={f.label}
            className={cn(
              "grid content-start gap-1 border-rule py-3.5 pr-3",
              i % 2 === 1 && "max-sm:border-l max-sm:pl-3",
              i >= 2 && "max-sm:border-t",
              i > 0 && "sm:border-l sm:pl-4",
            )}
          >
            <dt className="type-meta text-text-2">{f.label}</dt>
            <dd className="text-14 font-medium tabular-nums text-text wrap-anywhere">{f.value}</dd>
          </div>
        ))}
      </dl>
      {unknown && (
        <Notice>
          Animatrix couldn't read the graphics card here (inside Docker, for example). Choose what
          this computer has, so the recommendations fit it.
        </Notice>
      )}
      {open && (
        <form
          aria-label="Hardware"
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label htmlFor={ids.memory} className="grid gap-1.5 type-label">
            Graphics memory
            <select
              id={ids.memory}
              value={memory}
              onChange={(e) => setMemory(e.target.value)}
              className="h-9 rounded-control border border-rule-strong bg-panel px-3 text-14 text-text pointer-coarse:h-11"
            >
              {MEMORY_OPTIONS.map((gb) => (
                <option key={gb} value={gb}>
                  {gb === 0 ? "No graphics card" : `${gb} GB`}
                </option>
              ))}
            </select>
          </label>
          <label
            htmlFor={ids.shared}
            className="flex h-9 items-center gap-2 text-13 text-text pointer-coarse:h-11"
          >
            <input
              id={ids.shared}
              type="checkbox"
              checked={shared}
              onChange={(e) => setShared(e.target.checked)}
              className="size-4 accent-blue"
            />
            Shared memory (Apple silicon)
          </label>
          <Button type="submit" size="sm" loading={save.isPending} className="pointer-coarse:h-11">
            Save
          </Button>
          {hardware.source === "manual" && (
            <Button
              variant="ghost"
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => save.mutate({ clear: true }, { onSuccess: () => setEditing(false) })}
            >
              Use what was detected
            </Button>
          )}
          {editing && !unknown && (
            <Button
              variant="ghost"
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          )}
        </form>
      )}
    </section>
  );
}
