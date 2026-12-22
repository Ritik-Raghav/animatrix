import type { NotificationKind } from "@animatrix/shared";
import { useId, useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/cn";
import { useNotificationPrefs, writePrefs } from "./notification-prefs";
import { desktopSupported } from "./use-notification-alerts";

const KINDS: { kind: NotificationKind; label: string; description: string }[] = [
  { kind: "checkpoint", label: "Ready for review", description: "A step has a draft waiting for your decision." }, // prettier-ignore
  { kind: "render", label: "Render finished", description: "The final render is ready to check." },
  { kind: "finished", label: "Animation or speech ready", description: "A standalone animation or speech finished." }, // prettier-ignore
  { kind: "failed", label: "Job failed", description: "A step, animation or speech stopped with an error." }, // prettier-ignore
];

function Option({
  label,
  description,
  checked,
  onChange,
  disabled,
  children,
}: {
  label: string;
  description: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="border-b border-rule py-3 last:border-0">
      <div className="grid grid-cols-[16px_minmax(0,1fr)] gap-3">
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(v) => onChange(v === true)}
          aria-describedby={`${id}-d`}
          className="mt-0.5"
        />
        <div className="min-w-0">
          <label htmlFor={id} className={cn("type-label text-text", !disabled && "cursor-pointer")}>
            {label}
          </label>
          <p id={`${id}-d`} className="mt-0.5 text-13 text-text-2">
            {description}
          </p>
          {children}
        </div>
      </div>
    </div>
  );
}

const permissionOf = () => (desktopSupported() ? window.Notification.permission : "denied");

/** Settings › Notifications (F25): what pops up, desktop alerts and quiet hours. */
export function NotificationSettings() {
  const prefs = useNotificationPrefs();
  const [permission, setPermission] = useState<NotificationPermission>(permissionOf);
  const supported = desktopSupported();

  const setDesktop = async (on: boolean) => {
    if (on && permission !== "granted") {
      const answer = await window.Notification.requestPermission();
      setPermission(answer);
      if (answer !== "granted") return;
    }
    writePrefs((p) => ({ ...p, desktop: on }));
  };
  const desktopOn = prefs.desktop && permission === "granted";

  const timeInput =
    "h-9 rounded-control border border-rule-strong bg-panel-2 px-2 text-14 tabular-nums text-text disabled:cursor-not-allowed disabled:opacity-45";

  return (
    <section aria-labelledby="notifications-h" id="notifications" className="scroll-mt-20">
      <h2 id="notifications-h" className="type-heading">
        Notifications
      </h2>
      <p className="mt-1 text-14 text-text-2">
        The bell lists everything. Choose what also pops up while you work.
      </p>
      <div className="mt-3 border-y border-rule">
        {KINDS.map(({ kind, label, description }) => (
          <Option
            key={kind}
            label={label}
            description={description}
            checked={prefs.alerts[kind]}
            onChange={(on) => writePrefs((p) => ({ ...p, alerts: { ...p.alerts, [kind]: on } }))}
          />
        ))}
        <Option
          label="Desktop alerts"
          description={
            !supported
              ? "This browser can’t show desktop alerts."
              : permission === "denied"
                ? "Your browser blocks alerts from Animatrix. Allow notifications in this site’s settings, then switch this on."
                : "Also alert you through your system while Animatrix is open in a background tab."
          }
          checked={desktopOn}
          disabled={!supported || permission === "denied"}
          onChange={(on) => void setDesktop(on)}
        />
        <Option
          label="Quiet hours"
          description="Desktop alerts wait until quiet hours end, then arrive as one. Pop-ups in the app still show."
          checked={prefs.quiet.on}
          onChange={(on) => writePrefs((p) => ({ ...p, quiet: { ...p.quiet, on } }))}
        >
          <div className="mt-3 flex flex-wrap items-center gap-2 text-13 text-text-2">
            <label className="flex items-center gap-2">
              From
              <input
                type="time"
                className={timeInput}
                value={prefs.quiet.from}
                disabled={!prefs.quiet.on}
                onChange={(e) => {
                  const from = e.target.value;
                  if (from) writePrefs((p) => ({ ...p, quiet: { ...p.quiet, from } }));
                }}
              />
            </label>
            <label className="flex items-center gap-2">
              to
              <input
                type="time"
                className={timeInput}
                value={prefs.quiet.to}
                disabled={!prefs.quiet.on}
                onChange={(e) => {
                  const to = e.target.value;
                  if (to) writePrefs((p) => ({ ...p, quiet: { ...p.quiet, to } }));
                }}
              />
            </label>
          </div>
        </Option>
      </div>
    </section>
  );
}
