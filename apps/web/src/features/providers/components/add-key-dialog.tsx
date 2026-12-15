import type { ConnectionResult, LlmProviderId, Registry } from "@animatrix/shared";
import { ExternalLink } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { useAddProvider, useTestProvider, useUpdateProvider } from "../api";

export const field =
  "w-full rounded-control border border-rule-strong bg-panel-2 px-3 py-2 text-16 text-text aria-invalid:border-red";

type CloudId = Extract<LlmProviderId, "anthropic" | "openai" | "gemini">;

const PLACEHOLDER: Record<CloudId, string> = {
  anthropic: "sk-ant-…",
  openai: "sk-…",
  gemini: "AIza…",
};

/**
 * Paste a key, save it encrypted, and test it straight away. A rejected key stays in the
 * dialog so the creator can paste another without starting again.
 */
export function AddKeyDialog({
  registry,
  provider: initial,
  onClose,
}: {
  registry: Registry;
  provider: CloudId;
  onClose: () => void;
}) {
  const [provider, setProvider] = useState<CloudId>(initial);
  const [label, setLabel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const add = useAddProvider();
  const update = useUpdateProvider();
  const test = useTestProvider();
  const busy = add.isPending || update.isPending || test.isPending;
  const entry = registry.providers.find((p) => p.id === provider)!;
  const ids = { key: useId(), label: useId(), error: useId() };
  const cloud = registry.providers.filter((p) => p.kind === "cloud");

  async function submit() {
    setError(null);
    setResult(null);
    if (apiKey.trim().length < 8) {
      setError(`Paste your ${entry.label} API key.`);
      return;
    }
    try {
      const id = savedId
        ? (await update.mutateAsync({ id: savedId, apiKey: apiKey.trim() })).id
        : (
            await add.mutateAsync({
              provider,
              apiKey: apiKey.trim(),
              ...(label.trim() ? { label: label.trim() } : {}),
            })
          ).id;
      setSavedId(id);
      const outcome = await test.mutateAsync(id);
      if (outcome.status === "connected") {
        toast.success(`${entry.label} connected`, {
          description: `${outcome.models.length} supported ${outcome.models.length === 1 ? "model" : "models"} on this key.`,
        });
        onClose();
      } else {
        setResult(outcome);
        setApiKey("");
      }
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
          {!savedId && (
            <Segmented
              label="Provider"
              value={provider}
              onValueChange={(next) => {
                setProvider(next);
                setError(null);
              }}
              options={cloud.map((p) => ({ value: p.id as CloudId, label: p.label }))}
              className="w-full"
            />
          )}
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
              placeholder={PLACEHOLDER[provider]}
              aria-invalid={error || result ? true : undefined}
              aria-describedby={error || result ? ids.error : undefined}
              className={field + " h-11"}
            />
          </div>
          {!savedId && (
            <label className="grid gap-2 type-label" htmlFor={ids.label}>
              <span>
                Name <span className="font-normal text-text-2">(optional)</span>
              </span>
              <input
                id={ids.label}
                value={label}
                maxLength={40}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={`${entry.label}, or Work, Personal…`}
                className={field + " h-11"}
              />
            </label>
          )}
          {(error || result) && (
            <div id={ids.error} role="alert" className="grid gap-1 text-13">
              <p className="text-red">{error ?? result?.error}</p>
              {result && <p className="text-text-2">Paste another key and test again.</p>}
            </div>
          )}
          <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost" className="h-11 px-3">
                {savedId ? "Close" : "Cancel"}
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" className="h-11 px-4" loading={busy}>
              {busy ? "Testing the key" : "Save and test"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
