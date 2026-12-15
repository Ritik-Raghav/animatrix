import type { TtsProviderView, TtsRegistry } from "@animatrix/shared";
import { ExternalLink, MoreHorizontal, Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { STATUS } from "../format";
import { useAddTtsProvider, useRemoveTtsProvider, useTestTtsProvider } from "../voice-api";
import { field } from "./add-key-dialog";
import { SectionHeading } from "./section-heading";

type Entry = TtsRegistry["providers"][number];

function Status({ dot, children }: { dot?: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-2.5">
      <span
        aria-hidden
        className={cn("mt-1.5 size-2 shrink-0 rounded-mark", dot ?? "border border-text-3")}
      />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}

/** Adds a provider and tests it straight away, saying what to do if it isn't reachable. */
function useConnectTts() {
  const add = useAddTtsProvider();
  const test = useTestTtsProvider();
  return {
    pending: add.isPending || test.isPending,
    async connect(entry: Entry, apiKey?: string) {
      const row = await add.mutateAsync({ provider: entry.id, ...(apiKey ? { apiKey } : {}) });
      return { row, result: await test.mutateAsync(row.id) };
    },
  };
}

/** Voice providers (F05), one row each, in the same shape as Connections. */
export function VoiceProviders({
  registry,
  providers,
}: {
  registry: TtsRegistry;
  providers: TtsProviderView[];
}) {
  const [adding, setAdding] = useState<Entry | null>(null);
  return (
    <section aria-labelledby="voice-providers-h">
      <SectionHeading
        id="voice-providers-h"
        description="Where narration comes from. Recording your own voice needs no provider."
      >
        Voice providers
      </SectionHeading>
      <table
        aria-label="Voice providers"
        className="w-full table-fixed border-y border-rule text-left text-13"
      >
        <colgroup>
          <col className="sm:w-[27%]" />
          <col className="w-0 sm:w-[24%]" />
          <col className="w-0 sm:w-auto" />
          <col className="w-[7.25rem] sm:w-36" />
        </colgroup>
        <thead className="sr-only">
          <tr>
            <th scope="col">Provider</th>
            <th scope="col">Where it runs</th>
            <th scope="col">Status</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {registry.providers.map((entry) => {
            const row = providers.find((p) => p.provider === entry.id);
            return row ? (
              <ConnectedRow key={entry.id} entry={entry} row={row} />
            ) : (
              <AvailableRow key={entry.id} entry={entry} onAddKey={() => setAdding(entry)} />
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 max-w-[72ch] text-13 text-text-2">
        Qwen3-TTS runs on this computer and is free. ElevenLabs and OpenAI charge your own account
        per character.
      </p>
      {adding && <VoiceKeyDialog entry={adding} onClose={() => setAdding(null)} />}
    </section>
  );
}

function Cells({
  entry,
  detail,
  status,
  action,
}: {
  entry: Entry;
  detail: ReactNode;
  status: ReactNode;
  action: ReactNode;
}) {
  return (
    <tr className="border-t border-rule first:border-t-0">
      <th scope="row" className="py-3.5 pl-2 pr-3 text-left align-top font-normal sm:pl-3">
        <span className="block text-14 font-medium text-text">{entry.label}</span>
        <span className="mt-1 grid gap-1 text-text-2 sm:hidden">
          <span className="wrap-anywhere">{detail}</span>
          {status}
        </span>
      </th>
      <td className="py-3.5 pr-3 align-top tabular-nums text-text-2">
        <span className="hidden sm:inline">{detail}</span>
      </td>
      <td className="hidden py-3.5 pr-2 align-top text-text-2 sm:table-cell" aria-live="polite">
        {status}
      </td>
      <td className="py-2 pr-1 text-right align-top sm:pr-2">{action}</td>
    </tr>
  );
}

function AvailableRow({ entry, onAddKey }: { entry: Entry; onAddKey: () => void }) {
  const tts = useConnectTts();
  const local = entry.kind === "local";
  return (
    <Cells
      entry={entry}
      detail={local ? "Runs on this computer" : "No key added"}
      status={<Status>Not connected</Status>}
      action={
        local ? (
          <Button
            size="sm"
            aria-label={`Connect ${entry.label}`}
            className="pointer-coarse:h-11"
            loading={tts.pending}
            onClick={() =>
              void tts
                .connect(entry)
                .then(({ result }) =>
                  result.status === "connected"
                    ? toast.success(`${entry.label} connected`, {
                        description: `${result.voices} voices available.`,
                      })
                    : toast.warning(`${entry.label} was added but isn't reachable`, {
                        description: [result.error, result.hint].filter(Boolean).join(" "),
                      }),
                )
                .catch((err: Error) =>
                  toast.error(`${entry.label} couldn't be added`, { description: err.message }),
                )
            }
          >
            Connect
          </Button>
        ) : (
          <Button
            size="sm"
            icon={<Plus />}
            aria-label={`Add an API key for ${entry.label}`}
            className="pointer-coarse:h-11"
            onClick={onAddKey}
          >
            Add key
          </Button>
        )
      }
    />
  );
}

function ConnectedRow({ entry, row }: { entry: Entry; row: TtsProviderView }) {
  const test = useTestTtsProvider();
  const remove = useRemoveTtsProvider();
  const [confirming, setConfirming] = useState(false);
  const status = STATUS[row.status];
  return (
    <>
      <Cells
        entry={entry}
        detail={row.keyHint ? `Key ending ${row.keyHint}` : "Runs on this computer"}
        status={
          <Status dot={status.dot}>
            <span className={row.status === "connected" ? "" : "text-text"}>
              {row.status === "untested" ? status.label : (row.statusDetail ?? status.label)}
            </span>
          </Status>
        }
        action={
          <span className="inline-flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Test ${entry.label}`}
              className="text-text pointer-coarse:h-11"
              loading={test.isPending}
              onClick={() =>
                test.mutate(row.id, {
                  onSuccess: (result) => {
                    if (result.status !== "connected" && result.hint)
                      toast.warning(`${entry.label} isn't reachable`, { description: result.hint });
                  },
                  onError: (err) =>
                    toast.error(`${entry.label} couldn't be tested`, { description: err.message }),
                })
              }
            >
              Test
            </Button>
            <Menu>
              <MenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`More for ${entry.label}`}
                  className="pointer-coarse:size-11"
                >
                  <MoreHorizontal aria-hidden />
                </Button>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem className="text-red" onSelect={() => setConfirming(true)}>
                  Remove
                </MenuItem>
              </MenuContent>
            </Menu>
          </span>
        }
      />
      {confirming && (
        <Dialog open onOpenChange={(open) => !open && setConfirming(false)}>
          <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
            <DialogTitle className="type-heading">Remove {entry.label}?</DialogTitle>
            <DialogDescription className="mt-2 text-14 text-text-2">
              {row.keyHint ? "The stored key is deleted and can't be recovered. " : ""}
              If the default voice comes from {entry.label}, you'll choose another.
            </DialogDescription>
            <div className="mt-5 flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost" className="h-11 px-3">
                  Keep it
                </Button>
              </DialogClose>
              <Button
                variant="danger"
                className="h-11 px-4"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(row.id, {
                    onSuccess: () => {
                      setConfirming(false);
                      toast(`${entry.label} removed`);
                    },
                    onError: (err) =>
                      toast.error("It couldn't be removed", { description: err.message }),
                  })
                }
              >
                Remove
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** Paste a voice provider's key; it's saved encrypted and tested straight away. */
function VoiceKeyDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const tts = useConnectTts();
  const remove = useRemoveTtsProvider();
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ids = { key: useId(), error: useId() };

  async function submit() {
    setError(null);
    if (apiKey.trim().length < 8) {
      setError(`Paste your ${entry.label} API key.`);
      return;
    }
    try {
      const { row, result } = await tts.connect(entry, apiKey.trim());
      if (result.status === "connected") {
        toast.success(`${entry.label} connected`, {
          description: `${result.voices} voices on this key.`,
        });
        onClose();
        return;
      }
      // A key that doesn't work isn't kept: paste another.
      await remove.mutateAsync(row.id);
      setError(result.error ?? "The key didn't work.");
      setApiKey("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The key couldn't be saved.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-1/2 max-h-[calc(100dvh-2rem)] -translate-y-1/2 overflow-y-auto overscroll-contain p-5 sm:p-6">
        <DialogTitle className="type-heading">Add an API key</DialogTitle>
        <DialogDescription className="mt-1 text-14 text-text-2">
          The key is encrypted before it's stored and is never shown again; only its last four
          characters are.
        </DialogDescription>
        <form
          className="mt-5 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={ids.key} className="type-label">
                {entry.label} API key
              </label>
              <a
                href={entry.setupUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-13 text-text-2 underline-offset-4 hover:text-text hover:underline"
              >
                Get a key
                <ExternalLink aria-hidden className="size-3.5" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </div>
            <input
              id={ids.key}
              type="password"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? ids.error : undefined}
              className={field + " h-11"}
            />
          </div>
          {error && (
            <p id={ids.error} role="alert" className="text-13 text-red">
              {error}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost" className="h-11 px-3">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="primary"
              className="h-11 px-4"
              loading={tts.pending || remove.isPending}
            >
              {tts.pending ? "Testing the key" : "Save and test"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
