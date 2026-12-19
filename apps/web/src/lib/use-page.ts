import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";

/** Reads `?page=` from a route's search: a whole number from 2 up, else page 1. */
export function pageSearch(search: Record<string, unknown>): { page?: number } {
  const n = Number(search.page);
  return Number.isInteger(n) && n > 1 ? { page: n } : {};
}

/**
 * The list's page, kept in the address (`?page=3`) so Back and a shared link return to it.
 * Page 1 leaves the address clean. Changing page scrolls back to the top of the list.
 */
export function usePage(): [number, (page: number) => void] {
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const page = typeof search.page === "number" && search.page > 1 ? search.page : 1;
  const setPage = useCallback(
    (next: number) => {
      void navigate({
        to: ".",
        search: (prev: Record<string, unknown>) => ({ ...prev, page: next > 1 ? next : undefined }),
      });
    },
    [navigate],
  );
  return [page, setPage];
}

/** Page numbers to show: the first, the last, and one either side of the current one. */
export function pageWindow(page: number, count: number): (number | "gap")[] {
  const keep = new Set([1, count, page - 1, page, page + 1].filter((p) => p >= 1 && p <= count));
  const pages = [...keep].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (const p of pages) {
    const last = out.at(-1);
    if (typeof last === "number" && p - last === 2) out.push(last + 1);
    else if (typeof last === "number" && p - last > 2) out.push("gap");
    out.push(p);
  }
  return out;
}
