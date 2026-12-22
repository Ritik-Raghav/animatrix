// design-lint-allow-file literal-colour: the theme previews draw each theme's own colours, whatever theme is active.
import { createFileRoute } from "@tanstack/react-router";
import { RadioGroup } from "radix-ui";
import { Page, PageHeader } from "@/components/page";
import { Kbd } from "@/components/ui/kbd";
import { ChannelSettings } from "@/features/channel/channel-settings";
import { NotificationSettings } from "@/features/notifications/notification-settings";
import { cn } from "@/lib/cn";
import { isMac } from "@/lib/use-hotkey";
import { useTheme, type ThemePreference } from "@/providers/theme-context";

export const Route = createFileRoute("/settings")({ component: SettingsPage });

const THEMES: { value: ThemePreference; label: string; description: string }[] = [
  {
    value: "dark",
    label: "Graphite",
    description: "Neutral dark grey. Best for judging colour in long sessions.",
  },
  {
    value: "light",
    label: "Paper",
    description: "Light, for bright rooms. Video frames stay on graphite.",
  },
  { value: "system", label: "Match system", description: "Follows your operating system." },
];

/** A miniature of the theme: sidebar, header and a frame on the stage. */
function ThemeSwatch({ theme }: { theme: ThemePreference }) {
  const light = theme === "light";
  const bg = light ? "#f2f3f4" : "#1d1e20";
  const rule = light ? "#dcdfe2" : "#34363a";
  const text = light ? "#5b5f66" : "#9a9ca1";
  const blue = light ? "#16698a" : "#8fd2e8";
  return (
    <svg viewBox="0 0 120 68" aria-hidden className="w-full rounded-chip">
      {theme === "system" ? (
        <>
          <rect width="60" height="68" fill="#1d1e20" />
          <rect x="60" width="60" height="68" fill="#f2f3f4" />
        </>
      ) : (
        <rect width="120" height="68" fill={bg} />
      )}
      <path d="M26 0v68M26 12h94" stroke={theme === "system" ? "#5b5f66" : rule} strokeWidth="1" />
      <rect
        x="7"
        y="20"
        width="12"
        height="2"
        rx="1"
        fill={theme === "system" ? "#9a9ca1" : text}
      />
      <rect
        x="7"
        y="27"
        width="12"
        height="2"
        rx="1"
        fill={theme === "system" ? "#9a9ca1" : blue}
      />
      <rect
        x="7"
        y="34"
        width="12"
        height="2"
        rx="1"
        fill={theme === "system" ? "#9a9ca1" : text}
      />
      <rect x="40" y="22" width="64" height="36" fill="#18191b" />
      <circle cx="72" cy="40" r="10" fill="#1f4c9b" />
      <path d="M72 26v28" stroke="#22d3ee" strokeWidth="1" strokeDasharray="2 2" />
    </svg>
  );
}

function SettingsPage() {
  const { preference, setPreference } = useTheme();
  const mod = isMac() ? "⌘" : "Ctrl";

  return (
    <Page>
      <PageHeader
        title="Settings"
        description="Your channel, and how the studio looks and alerts you in this browser."
      />
      <div className="grid max-w-3xl gap-12">
        <ChannelSettings />

        <section aria-labelledby="theme-h">
          <h2 id="theme-h" className="type-heading">
            Theme
          </h2>
          <p className="mt-1 text-14 text-text-2">
            The stage behind your video stays graphite in every theme.
          </p>
          <RadioGroup.Root
            aria-labelledby="theme-h"
            value={preference}
            onValueChange={(v) => setPreference(v as ThemePreference)}
            className="mt-4 grid gap-3 sm:grid-cols-3"
          >
            {THEMES.map(({ value, label, description }) => (
              <RadioGroup.Item
                key={value}
                value={value}
                className={cn(
                  "group grid content-start gap-3 rounded-control border border-rule p-3 text-left transition-colors duration-120 hover:border-rule-strong",
                  "data-[state=checked]:border-blue data-[state=checked]:bg-blue-wash",
                )}
              >
                <ThemeSwatch theme={value} />
                <span>
                  <span className="block type-label text-text">{label}</span>
                  <span className="mt-0.5 block text-13 text-text-2 group-data-[state=checked]:text-text">
                    {description}
                  </span>
                </span>
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </section>

        <NotificationSettings />

        <section aria-labelledby="keys-h">
          <h2 id="keys-h" className="type-heading">
            Keyboard shortcuts
          </h2>
          <dl className="mt-3 border-y border-rule text-14">
            {[
              { keys: [mod, "K"], label: "Search and run any action" },
              { keys: [mod, "Enter"], label: "Submit the composer" },
              { keys: ["["], label: "Collapse or expand the sidebar" },
              { keys: ["Esc"], label: "Close a dialog or menu" },
            ].map(({ keys, label }) => (
              <div
                key={label}
                className="flex items-center justify-between border-b border-rule py-2.5 last:border-0"
              >
                <dt className="text-text-2">{label}</dt>
                <dd className="flex gap-1">
                  {keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Page>
  );
}
