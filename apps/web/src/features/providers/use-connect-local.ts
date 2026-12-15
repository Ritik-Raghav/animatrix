import type { CliProvider } from "@animatrix/shared";
import { toast } from "sonner";
import { useAddProvider, useTestProvider } from "./api";

/** Connects a local runtime and tests it straight away. */
export function useConnectLocal() {
  const add = useAddProvider();
  const test = useTestProvider();
  return {
    pending: add.isPending || test.isPending,
    connect: async (provider: "ollama" | "lmstudio" | CliProvider, name: string) => {
      try {
        const row = await add.mutateAsync({ provider });
        const result = await test.mutateAsync(row.id);
        if (result.status === "connected") toast.success(`${name} connected`);
        else
          toast.warning(`${name} was added but isn't reachable`, {
            description: result.hint ?? result.error,
          });
      } catch (err) {
        toast.error(`${name} couldn't be added`, {
          description: err instanceof Error ? err.message : undefined,
        });
      }
    },
  };
}
