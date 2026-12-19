import { RowsSkeleton } from "@/components/rows-skeleton";
import {
  DISK_CATEGORY_LABEL,
  type DiskCategory,
  type DiskItem,
  type DiskView,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/page";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatSize, freedNote } from "@/lib/disk";
import { usePage } from "@/lib/use-page";
import { STORAGE_PAGE_SIZE, storageQuery, useCleanUp, useDeleteItem } from "./storage-api";

/*
 * Colour says whose the space is: blue for what you made (darker for projects, lighter for
 * animations and speech), greys for the tools and the Library, red for what can be cleaned up.
 */
const SWATCH: Record<DiskCategory, string> = {
  projects: "var(--blue)",
  animations: "color-mix(in oklab, var(--blue) 62%, var(--panel-2))",
  speech: "color-mix(in oklab, var(--blue) 36%, var(--panel-2))",
  library: "var(--text-2)",
  voice: "var(--text-3)",
  other: "var(--rule-strong)",
  leftovers: "var(--red)",
};

const KIND_LABEL: Record<DiskItem["kind"], string> = {
  project: "Project",
  animation: "Animation",
  speech: "Text to speech",
};

const percent = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/** The data folder as one bar, a segment per category, with the sizes beside it. */
function Meter({ view }: { view: DiskView }) {
  // Anything under 1 MB (a log file, say) would only add noise.
  const shown = view.categories.filter((c) => c.bytes >= 1e6);
  const free = view.disk.free;
  return (
    <section aria-labelledby="storage-used" className="border-b border-rule pb-6">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span id="storage-used" className="type-title tabular-nums">
          {formatSize(view.used)}
        </span>
        <span className="text-14 text-text-2">
          used by Animatrix
          {free !== null && view.disk.size !== null
            ? `. ${formatSize(free)} free on this disk of ${formatSize(view.disk.size)}.`
            : "."}
        </span>
      </p>
      <p className="mt-1 text-13 break-all text-text-2">{view.folder}</p>
      <div
        role="img"
        aria-label={shown.map((c) => `${DISK_CATEGORY_LABEL[c.id]} ${formatSize(c.bytes)}`).join(", ")} // prettier-ignore
        className="mt-5 flex h-3 w-full gap-px overflow-hidden rounded-chip bg-panel-2"
      >
        {shown.map((c) => (
          <span
            key={c.id}
            className="h-full min-w-0.5"
            style={{ width: `${percent(c.bytes, view.used)}%`, background: SWATCH[c.id] }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-13">
        {shown.map((c) => (
          <li key={c.id} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-chip"
              style={{ background: SWATCH[c.id] }}
            />
            <span className="text-text">{DISK_CATEGORY_LABEL[c.id]}</span>
            <span className="tabular-nums text-text-2">{formatSize(c.bytes)}</span>
          </li>
        ))}
      </ul>
      {view.categories.some((c) => c.id === "voice" && c.bytes > 1e8) && (
        <p className="mt-3 text-13 text-text-2">
          The local voice’s models live outside this folder, in the shared model cache. Manage it in{" "}
          <Link to="/providers" search={{ tab: "voice" }} className="text-blue hover:underline">
            AI providers
          </Link>
          .
        </p>
      )}
    </section>
  );
}

/** "Voice 60 MB, animation 176 MB, sound 39 MB and renders 226 MB." for a project. */
function partsLine(item: DiskItem) {
  const parts = item.parts.filter((p) => p.bytes > 0);
  if (!parts.length) return KIND_LABEL[item.kind];
  const list = parts.map((p, i) => `${i ? p.label.toLowerCase() : p.label} ${formatSize(p.bytes)}`);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0];
  return `${KIND_LABEL[item.kind]}. ${joined}`;
}

function Row({ item, onDelete }: { item: DiskItem; onDelete: () => void }) {
  return (
    <tr className="border-t border-rule first:border-t-0">
      <th scope="row" className="py-2.5 pr-3 pl-1 text-left align-middle font-normal">
        <Link
          to={item.href}
          className="line-clamp-2 text-14 font-medium text-text hover:underline sm:block sm:truncate"
        >
          {item.title}
        </Link>
        <span className="block text-13 text-text-2 sm:truncate">{partsLine(item)}</span>
      </th>
      <td className="w-24 py-2.5 pr-3 text-right align-middle text-14 tabular-nums sm:w-28">
        {formatSize(item.bytes)}
      </td>
      <td className="w-11 py-2.5 pr-1 text-right align-middle">
        <Menu>
          <MenuTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`More for ${item.title}`}
              className="pointer-coarse:size-11"
            >
              <MoreHorizontal aria-hidden />
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem asChild>
              <Link to={item.href}>Open</Link>
            </MenuItem>
            <MenuSeparator />
            <MenuItem className="text-red" onSelect={onDelete}>
              Delete permanently
            </MenuItem>
          </MenuContent>
        </Menu>
      </td>
    </tr>
  );
}

function Confirm({
  title,
  children,
  action,
  pending,
  onConfirm,
  onClose,
}: {
  title: string;
  children: string;
  action: string;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
        <DialogTitle className="type-heading">{title}</DialogTitle>
        <DialogDescription className="mt-2 text-14 text-text-2">{children}</DialogDescription>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost" className="h-11 px-3">
              Keep it
            </Button>
          </DialogClose>
          <Button variant="danger" className="h-11 px-4" loading={pending} onClick={onConfirm}>
            {action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Storage: how much of this computer Animatrix uses, what uses it, and what can go. */
export function StoragePage() {
  const [page, setPage] = usePage();
  const storage = useQuery(storageQuery(page));
  const remove = useDeleteItem();
  const clean = useCleanUp();
  const [deleting, setDeleting] = useState<DiskItem | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const view = storage.data;
  const leftovers = view?.leftovers;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  return (
    <Page className="max-w-[1024px]">
      <PageHeader
        title="Storage"
        description="What Animatrix keeps on this computer, and what you can delete to free space."
      />
      {storage.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 py-2">
          <p className="text-16 font-semibold">Storage didn’t load</p>
          <p className="text-14 text-text-2">{storage.error.message}</p>
          <Button onClick={() => void storage.refetch()}>Try again</Button>
        </div>
      ) : !view ? (
        <div aria-busy="true">
          {/* The meter: the total, the folder, the bar and its legend. */}
          <div className="grid gap-3 border-b border-rule pb-6">
            <Skeleton className="h-9 w-56 max-w-full" />
            <Skeleton className="h-3 w-80 max-w-full" />
            <Skeleton className="mt-2 h-3" />
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {["w-24", "w-28", "w-32", "w-24"].map((w, i) => (
                <Skeleton key={i} className={`h-3 ${w}`} />
              ))}
            </div>
          </div>
          <Skeleton className="mt-8 mb-3 h-4 w-36" />
          <RowsSkeleton rows={5} label="Loading what uses space" />
        </div>
      ) : (
        <>
          <Meter view={view} />

          {leftovers && leftovers.bytes > 0 && (
            <section
              aria-label="Leftovers"
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-rule py-4"
            >
              <p className="max-w-[60ch] text-14">
                <span className="font-medium">{formatSize(leftovers.bytes)} of leftovers</span>
                <span className="text-text-2">
                  {": "}
                  {[
                    leftovers.folders &&
                      count(leftovers.folders, "folder from a deleted item", "folders from deleted items"), // prettier-ignore
                    leftovers.files &&
                      count(leftovers.files, "file of a removed Library sound", "files of removed Library sounds"), // prettier-ignore
                  ]
                    .filter(Boolean)
                    .join(" and ")}
                  . Nothing in the studio uses them.
                </span>
              </p>
              <Button className="h-11 md:h-9 pointer-coarse:h-11" onClick={() => setCleaning(true)}>
                Clean up
              </Button>
            </section>
          )}

          <section aria-labelledby="storage-items" className="mt-8">
            <div className="mb-2 flex items-baseline justify-between gap-4">
              <h2 id="storage-items" className="type-heading">
                What uses space
              </h2>
              <p className="text-13 tabular-nums text-text-2">
                {count(view.total, "item", "items")}, largest first
              </p>
            </div>
            {view.items.length ? (
              <table
                aria-label="What uses space"
                className="w-full table-fixed border-y border-rule text-left"
              >
                <tbody>
                  {view.items.map((item) => (
                    <Row key={item.id} item={item} onDelete={() => setDeleting(item)} />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="border-y border-rule py-4 text-14 text-text-2">
                No projects, animations or voiceovers yet.
              </p>
            )}
            <Pagination
              label="Storage pages"
              page={page}
              pageSize={STORAGE_PAGE_SIZE}
              total={view.total}
              onPage={setPage}
            />
          </section>
        </>
      )}

      {deleting && (
        <Confirm
          title={`Delete ${deleting.title}?`}
          action="Delete permanently"
          pending={remove.isPending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            remove.mutate(deleting, {
              onSuccess: ({ freedBytes }) => {
                toast(`${deleting.title} deleted`, { description: freedNote(freedBytes) });
                setDeleting(null);
              },
              onError: (err) => toast.error("It wasn’t deleted", { description: err.message }),
            })
          }
        >
          {`This can’t be undone. Its files (${formatSize(deleting.bytes)}) are removed from this computer.${deleting.kind === "project" ? " If it came from the Topic queue, the topic goes back to the queue." : ""}`}
        </Confirm>
      )}
      {cleaning && leftovers && (
        <Confirm
          title="Clean up the leftovers?"
          action="Clean up"
          pending={clean.isPending}
          onClose={() => setCleaning(false)}
          onConfirm={() =>
            clean.mutate(undefined, {
              onSuccess: ({ freedBytes }) => {
                toast("Leftovers cleaned up", { description: freedNote(freedBytes) });
                setCleaning(false);
              },
              onError: (err) => toast.error("Nothing was cleaned up", { description: err.message }),
            })
          }
        >
          {`This can’t be undone. ${formatSize(leftovers.bytes)} of files nothing in the studio uses are removed from this computer: folders left by deleted items, and the files of sounds removed from the Library that no mix, current or earlier, mentions.`}
        </Confirm>
      )}
    </Page>
  );
}
