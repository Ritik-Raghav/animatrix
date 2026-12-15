import type { CliProvider, LocalRuntime, ProviderView, Registry } from "@animatrix/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MoreHorizontal, Plus, RotateCw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { cliQuery, keys, useRemoveProvider, useTestProvider } from "../api";
import { useConnectLocal } from "../use-connect-local";
import { connectionName, STATUS } from "../format";
import { AddKeyDialog } from "./add-key-dialog";
import { SectionHeading } from "./section-heading";

type Entry = Registry["providers"][number];
type CloudId = "anthropic" | "openai" | "gemini";

const ACCOUNT: Record<CliProvider, string> = {
  claudeCode: "Claude account",
  codex: "ChatGPT account",
  antigravity: "Google account",
};

const GROUPS = [
  {
    kind: "cli",
    title: "Signed-in accounts",
    note: "Uses the plan you already pay for. No API key.",
  },
  { kind: "cloud", title: "API keys", note: "Paid per use on your own provider account." },
  {
    kind: "local",
    title: "Models on this computer",
    note: "Free and private. Nothing leaves this machine.",
  },
] as const;

/** Filled dot: a connection with a status. Hollow ring: available but not connected. */
function Dot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("mt-1.5 size-2 shrink-0 rounded-mark", className ?? "border border-text-3")}
    />
  );
}

function Status({ dot, children }: { dot?: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-2.5">
      <Dot className={dot} />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}

/**
 * Every way to reach a model, in one list grouped by how it's paid for (F04, F04-T21). A
 * provider appears once: its connections when it has some, otherwise what it takes to add one.
 */
export function Connections({
  registry,
  providers,
  runtimes,
  localPending,
  refreshing,
  onRefresh,
}: {
  registry: Registry;
  providers: ProviderView[];
  runtimes: LocalRuntime[] | undefined;
  localPending: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [adding, setAdding] = useState<CloudId | null>(null);
  const cli = useQuery(cliQuery);
  const client = useQueryClient();

  return (
    <section aria-labelledby="connections-h">
      <SectionHeading
        id="connections-h"
        description="Any connected model can be chosen for any step."
        aside={
          <Button
            variant="ghost"
            size="sm"
            className="text-text pointer-coarse:h-11"
            icon={
              <RotateCw
                className={cn((refreshing || cli.isFetching) && "motion-safe:animate-spin")}
              />
            }
            disabled={refreshing || cli.isFetching}
            onClick={() => {
              onRefresh();
              void cli.refetch();
            }}
          >
            Check again
          </Button>
        }
      >
        Connections
      </SectionHeading>

      <table
        aria-label="Connections"
        className="w-full table-fixed border-b border-rule text-left text-13"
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
            <th scope="col">Account, key or address</th>
            <th scope="col">Status</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        {GROUPS.map((group) => {
          const entries = registry.providers.filter((p) => p.kind === group.kind);
          if (!entries.length) return null;
          return (
            <tbody key={group.kind}>
              <tr className="border-t border-rule bg-panel">
                <th
                  scope="rowgroup"
                  colSpan={4}
                  className="px-2 py-2 text-left font-normal sm:px-3"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <h3 className="font-semibold text-text">{group.title}</h3>
                    <span className="text-text-2">{group.note}</span>
                  </div>
                </th>
              </tr>
              {entries.flatMap((entry) => {
                const rows = providers.filter((p) => p.provider === entry.id);
                if (rows.length)
                  return rows.map((row) => (
                    <ConnectionRow
                      key={row.id}
                      registry={registry}
                      entry={entry}
                      row={row}
                      onAddKey={() => setAdding(entry.id as CloudId)}
                    />
                  ));
                return [
                  <AvailableRow
                    key={entry.id}
                    entry={entry}
                    cli={cli.data?.providers.find((c) => c.provider === entry.id)}
                    cliPending={cli.isPending}
                    runtime={runtimes?.find((r) => r.provider === entry.id)}
                    localPending={localPending}
                    onAddKey={() => setAdding(entry.id as CloudId)}
                  />,
                ];
              })}
            </tbody>
          );
        })}
      </table>
      <p className="mt-3 max-w-[72ch] text-13 text-text-2">
        Signed-in accounts count toward the plan's usage limits. A fallback that uses an API key is
        charged separately.
      </p>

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

/** The provider's name. On phones its detail and status stack underneath. */
function Name({ label, detail, status }: { label: string; detail: ReactNode; status: ReactNode }) {
  return (
    <th scope="row" className="py-3.5 pl-2 pr-3 text-left align-top font-normal sm:pl-3">
      <span className="block text-14 font-medium text-text wrap-anywhere">{label}</span>
      <span className="mt-1 grid gap-1 text-text-2 sm:hidden">
        {detail && <span className="wrap-anywhere">{detail}</span>}
        {status}
      </span>
    </th>
  );
}

function Detail({ children }: { children: ReactNode }) {
  return (
    <td className="py-3.5 pr-3 align-top tabular-nums text-text-2 wrap-anywhere">
      <span className="hidden sm:inline">{children}</span>
    </td>
  );
}

function SetupLink({ entry, children }: { entry: Entry; children: ReactNode }) {
  return (
    <a
      href={entry.setupUrl}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-control px-2 text-text-2 underline-offset-4 hover:text-text hover:underline pointer-coarse:h-11"
    >
      {children}
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only"> for {entry.label} (opens in a new tab)</span>
    </a>
  );
}

/** A provider with no connection yet: what it would take to add one. */
function AvailableRow({
  entry,
  cli,
  cliPending,
  runtime,
  localPending,
  onAddKey,
}: {
  entry: Entry;
  cli: { ready: boolean; detail: string } | undefined;
  cliPending: boolean;
  runtime: LocalRuntime | undefined;
  localPending: boolean;
  onAddKey: () => void;
}) {
  const local = useConnectLocal();
  const connect = (
    <Button
      size="sm"
      aria-label={`Connect ${entry.label}`}
      className="pointer-coarse:h-11"
      disabled={local.pending}
      onClick={() => void local.connect(entry.id as "ollama", entry.label)}
    >
      Connect
    </Button>
  );

  let detail: ReactNode;
  let status: ReactNode;
  let action: ReactNode = null;
  if (entry.kind === "cli") {
    detail = ACCOUNT[entry.id as CliProvider];
    if (cliPending) status = <Status>Checking the sign-in</Status>;
    else if (!cli) status = <Status>Sign-in couldn't be checked</Status>;
    else {
      status = <Status>{cli.ready ? `${cli.detail}. Not connected yet.` : cli.detail}</Status>;
      action = cli.ready ? connect : <SetupLink entry={entry}>Set up</SetupLink>;
    }
  } else if (entry.kind === "cloud") {
    detail = "No key added";
    status = <Status>Not connected</Status>;
    action = (
      <Button
        size="sm"
        icon={<Plus />}
        aria-label={`Add an API key for ${entry.label}`}
        className="pointer-coarse:h-11"
        onClick={onAddKey}
      >
        Add key
      </Button>
    );
  } else {
    detail = runtime?.baseUrl ?? entry.defaultBaseUrl;
    if (localPending) status = <Status>Looking for {entry.label}</Status>;
    else if (runtime?.reachable) {
      const n = runtime.models.length;
      status = (
        <Status>
          Running, {n} {n === 1 ? "model" : "models"}. Not connected yet.
        </Status>
      );
      action = connect;
    } else {
      status = <Status>Not running</Status>;
      action = <SetupLink entry={entry}>Get {entry.label}</SetupLink>;
    }
  }

  return (
    <tr className="border-t border-rule">
      <Name label={entry.label} detail={detail} status={status} />
      <Detail>{detail}</Detail>
      <td className="hidden py-3.5 pr-2 align-top text-text-2 sm:table-cell">{status}</td>
      <td className="py-2 pr-2 text-right align-top sm:pr-3">{action}</td>
    </tr>
  );
}

function ConnectionRow({
  registry,
  entry,
  row,
  onAddKey,
}: {
  registry: Registry;
  entry: Entry;
  row: ProviderView;
  onAddKey: () => void;
}) {
  const test = useTestProvider();
  const remove = useRemoveProvider();
  const [confirming, setConfirming] = useState(false);
  const status = STATUS[row.status];
  const name = connectionName(registry, row);
  const detail =
    entry.kind === "cli"
      ? ACCOUNT[entry.id as CliProvider]
      : row.keyHint
        ? `Key ending ${row.keyHint}`
        : (row.baseUrl ?? entry.defaultBaseUrl ?? "");

  const state = (
    <Status dot={status.dot}>
      <span
        className={
          row.status === "connected" || row.status === "untested" ? "text-text-2" : "text-text"
        }
      >
        {row.status === "untested" ? status.label : (row.statusDetail ?? status.label)}
      </span>
    </Status>
  );

  return (
    <tr className="border-t border-rule">
      <Name label={name} detail={detail} status={state} />
      <Detail>{detail}</Detail>
      <td className="hidden py-3.5 pr-2 align-top sm:table-cell" aria-live="polite">
        {state}
      </td>
      <td className="py-2 pr-1 text-right align-top sm:pr-2">
        <span className="inline-flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Test ${name}`}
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
              {entry.kind === "cloud" && (
                <>
                  <MenuItem onSelect={onAddKey}>Add another key</MenuItem>
                  <MenuSeparator />
                </>
              )}
              <MenuItem className="text-red" onSelect={() => setConfirming(true)}>
                Remove
              </MenuItem>
            </MenuContent>
          </Menu>
        </span>
        {confirming && (
          <Dialog open onOpenChange={(open) => !open && setConfirming(false)}>
            <DialogContent className="top-1/2 -translate-y-1/2 p-5 text-left sm:p-6">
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
      </td>
    </tr>
  );
}
