import type { QueryClient } from "@tanstack/react-query";

/** The longest a page change waits for its data before showing the page anyway. */
export const PAGE_WAIT_MS = 700;

type Query = Parameters<QueryClient["ensureQueryData"]>[0];
/** Any `queryOptions(...)`: their precise types don't line up with the client's loose one. */
type AnyQuery = { queryKey: readonly unknown[] };

/**
 * A route loader's body: fetch what the page shows before it opens, so the current page stays
 * up (with the progress line) instead of flashing placeholders. The router also runs it when a
 * link is hovered, so most pages open with their data ready. It waits at most 0.7 s: anything
 * slower (a model probe, say) finishes on the page under its own placeholders. Errors are left
 * for the page to show, with its own retry.
 */
export function pageData(client: QueryClient, ...queries: AnyQuery[]): Promise<void> {
  const all = Promise.all(
    queries.map((q) => client.ensureQueryData(q as Query).catch(() => undefined)),
  );
  const cap = new Promise<void>((resolve) => setTimeout(resolve, PAGE_WAIT_MS));
  return Promise.race([all.then(() => undefined), cap]);
}
