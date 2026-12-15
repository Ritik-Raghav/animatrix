import type { LlmProviderId, ProviderView, Registry } from "@animatrix/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Cpu, KeyRound, MoreHorizontal, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { keys, useRemoveProvider, useTestProvider } from "../api";
import { useConnectLocal } from "../use-connect-local";
import { connectionName, STATUS } from "../format";
import { AddKeyDialog } from "./add-key-dialog";
import { SectionHeading } from "./section-heading";

type CloudId = Extract<LlmProviderId, "anthropic" | "openai" | "gemini">;

export function Connections({
  registry,
  providers,
}: {
  registry: Registry;
  providers: ProviderView[];
}) {
  const [adding, setAdding] = useState<CloudId | null>(null);
  const local = useConnectLocal();
  const cloud = registry.providers.filter((p) => p.kind === "cloud");
  const runtimes = registry.providers.filter((p) => p.kind === "local");
  const client = useQueryClient();

  return (
    <section aria-labelledby="connections-h">
      <SectionHeading
        id="connections-h"
        aside={
          providers.length > 0 && (
            <Menu>
              <MenuTrigger asChild>
                <Button size="sm" icon={<Plus />} className="pointer-coarse:h-11">
                  Add a provider
                </Button>
              </MenuTrigger>
              <MenuContent align="end" className="w-60">
                <MenuLabel>With an API key</MenuLabel>
                {cloud.map((p) => (
                  <MenuItem key={p.id} onSelect={() => setAdding(p.id as CloudId)}>
                    <KeyRound aria-hidden className="size-4 text-text-2" />
                    {p.label}
                  </MenuItem>
                ))}
                <MenuSeparator />
                <MenuLabel>On this computer</MenuLabel>
                {runtimes.map((p) => (
                  <MenuItem
                    key={p.id}
                    disabled={local.pending}
                    onSelect={() => void local.connect(p.id as "ollama" | "lmstudio", p.label)}
                  >
                    <Cpu aria-hidden className="size-4 text-text-2" />
                    {p.label}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          )
        }
      >
        Connections
      </SectionHeading>

      {providers.length === 0 ? (
        <div className="grid border-y border-rule sm:grid-cols-2 sm:divide-x sm:divide-rule max-sm:divide-y max-sm:divide-rule">
          <div className="grid content-start gap-3 py-6 sm:pr-8">
            <KeyRound aria-hidden className="size-5 text-text-2" />
            <h3 className="text-16 font-semibold">Use an API key</h3>
            <p className="max-w-[44ch] text-14 text-text-2">
              Claude, OpenAI or Gemini. The strongest writing, paid per use on your own account.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              {cloud.map((p) => (
                <Button
                  key={p.id}
                  className="pointer-coarse:h-11"
                  onClick={() => setAdding(p.id as CloudId)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid content-start gap-3 py-6 sm:pl-8">
            <Cpu aria-hidden className="size-5 text-text-2" />
            <h3 className="text-16 font-semibold">Run models on this computer</h3>
            <p className="max-w-[44ch] text-14 text-text-2">
              Ollama or LM Studio. Free and private: nothing leaves this machine. Below is what
              Animatrix found installed.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              {runtimes.map((p) => (
                <Button
                  key={p.id}
                  className="pointer-coarse:h-11"
                  disabled={local.pending}
                  onClick={() => void local.connect(p.id as "ollama" | "lmstudio", p.label)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-rule border-t border-rule">
          {providers.map((row) => (
            <ConnectionRow key={row.id} registry={registry} row={row} />
          ))}
        </ul>
      )}

      {adding && (
        <AddKeyDialog
          registry={registry}
          provider={adding}
          onClose={() => {
            setAdding(null);
            void client.invalidateQueries({ queryKey: keys.providers });
          }}
        />
      )}
    </section>
  );
}

function ConnectionRow({ registry, row }: { registry: Registry; row: ProviderView }) {
  const test = useTestProvider();
  const remove = useRemoveProvider();
  const [confirming, setConfirming] = useState(false);
  const status = STATUS[row.status];
  const name = connectionName(registry, row);
  const where = row.keyHint
    ? `Key ending ${row.keyHint}`
    : (row.baseUrl ?? registry.providers.find((p) => p.id === row.provider)?.defaultBaseUrl ?? "");

  return (
    <li className="flex min-h-14 items-center gap-x-4 py-3 sm:px-2">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-mark", status.dot)} />
      <span className="grid min-w-0 flex-1 gap-0.5 sm:flex sm:items-baseline sm:gap-4">
        <span className="text-14 font-medium text-text sm:w-48 sm:shrink-0">{name}</span>
        <span className="text-13 tabular-nums text-text-2 sm:w-44 sm:shrink-0">{where}</span>
        <span
          className={cn(
            "min-w-0 text-13",
            row.status === "connected" ? "text-text-2" : "text-text",
          )}
          aria-live="polite"
        >
          {row.status === "untested" ? status.label : (row.statusDetail ?? status.label)}
        </span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1 self-start sm:self-center">
        <Button
          variant="ghost"
          size="sm"
          className="text-text pointer-coarse:h-11"
          loading={test.isPending}
          onClick={() =>
            test.mutate(row.id, {
              onError: (err) =>
                toast.error(`${name} couldn't be tested`, { description: err.message }),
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
              aria-label={`More for ${name}`}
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
      {confirming && (
        <Dialog open onOpenChange={(open) => !open && setConfirming(false)}>
          <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
            <DialogTitle className="type-heading">Remove {name}?</DialogTitle>
            <DialogDescription className="mt-2 text-14 text-text-2">
              {row.keyHint
                ? "The stored key is deleted and can't be recovered; you'd paste it again to reconnect. "
                : ""}
              Steps that use one of its models lose that choice.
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
                      toast(`${name} removed`);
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
    </li>
  );
}
