import {
  LIBRARY_TYPE_LABEL,
  LIBRARY_TYPES,
  type LibraryItem,
  type LibraryType,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MoreHorizontal, Pause, Play, Plus, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { Pagination } from "@/components/pagination";
import { usePage } from "@/lib/use-page";
import { AddSoundDialog } from "./add-sound-dialog";
import { libraryQuery, useRemoveSound } from "./library-api";

const PAGE = 50;
const field =
  "h-11 md:h-9 pointer-coarse:h-11 min-w-0 rounded-control border border-rule-strong bg-panel-2 px-3 text-13 text-text";
/** Short effects in seconds ("0.4 s"), longer sounds as minutes ("1:05"). */
const clock = (s: number) =>
  s < 10
    ? `${s.toFixed(1)} s`
    : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** "Effect by LordSonny", "Voice, Text to speech, Aiden": the row's second line. */
function describe(item: LibraryItem) {
  const type = TYPE_SHORT[item.type];
  const who = !item.byline
    ? type
    : item.licence && item.licence.id !== "own"
      ? `${type} by ${item.byline}`
      : `${type}, ${item.byline}`;
  return item.vocals ? `${who}. Has vocals, so the sound designer skips it` : who;
}
const TYPE_SHORT: Record<LibraryType, string> = {
  music: "Music",
  sfx: "Effect",
  voice: "Voice",
  video: "Video",
};
const NOUN: Record<LibraryType, [string, string]> = {
  music: ["music track", "music tracks"],
  sfx: ["sound effect", "sound effects"],
  voice: ["narration", "narrations"],
  video: ["video", "videos"],
};

/** "41 music tracks, 184 sound effects and 2 narrations." */
function summary(items: LibraryItem[]) {
  const parts = LIBRARY_TYPES.flatMap((t) => {
    const n = items.filter((i) => i.type === t).length;
    return n ? [`${n.toLocaleString("en-GB")} ${NOUN[t][n === 1 ? 0 : 1]}`] : [];
  });
  if (!parts.length) return "";
  return parts.length === 1
    ? `${parts[0]}.`
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}.`;
}

function Row({
  item,
  playing,
  elapsed,
  onPlay,
  onRemove,
}: {
  item: LibraryItem;
  playing: boolean;
  elapsed: number;
  onPlay: () => void;
  onRemove: () => void;
}) {
  return (
    <tr className={cn("border-t border-rule first:border-t-0", playing && "bg-panel-2")}>
      <td className="w-12 py-2 pl-1 align-middle">
        <Button
          size="icon-sm"
          variant={playing ? "primary" : "ghost"}
          aria-label={`${playing ? "Pause" : "Play"} ${item.title}`}
          disabled={!item.playUrl}
          onClick={onPlay}
          icon={playing ? <Pause /> : <Play />}
        />
      </td>
      <th scope="row" className="py-2 pr-3 text-left align-middle font-normal">
        <span className="block truncate text-14 font-medium text-text">{item.title}</span>
        <span className="block truncate text-12 text-text-2">
          {describe(item)}
          {/* Narrow screens have no licence column: say it here, and flag a problem. */}
          {item.licence && (
            <span className={cn("xl:hidden", item.licence.problem && "text-amber")}>
              {`. ${item.licence.problem ?? item.licence.label}`}
            </span>
          )}
        </span>
      </th>
      <td className="w-24 py-2 pr-3 text-right align-middle text-13 tabular-nums text-text-2 max-sm:w-16">
        {item.duration === null
          ? "–"
          : playing
            ? `${clock(elapsed)} / ${clock(item.duration)}`
            : clock(item.duration)}
      </td>
      <td className="hidden w-48 py-2 pr-3 align-middle text-13 xl:table-cell">
        {item.licence ? (
          <span
            className={cn("block truncate", item.licence.problem ? "text-amber" : "text-text-2")}
            title={item.licence.problem ?? item.licence.label}
          >
            {item.licence.problem ?? item.licence.label}
          </span>
        ) : (
          <span className="text-text-2">Made in the studio</span>
        )}
      </td>
      <td className="hidden w-44 py-2 pr-3 align-middle text-13 lg:table-cell">
        {item.usedIn.length ? (
          <Link
            to={item.usedIn[0]!.href}
            className="block truncate text-blue hover:underline"
            title={item.usedIn.map((u) => u.title).join(", ")}
          >
            {item.usedIn[0]!.title}
            {item.usedIn.length > 1 && ` and ${item.usedIn.length - 1} more`}
          </Link>
        ) : (
          <span className="text-text-2">Not used yet</span>
        )}
      </td>
      <td className="w-11 py-2 pr-1 text-right align-middle">
        <Menu>
          <MenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={`More for ${item.title}`}>
              <MoreHorizontal aria-hidden />
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            {item.downloadUrl && (
              <MenuItem asChild>
                <a href={item.downloadUrl} download>
                  Download
                </a>
              </MenuItem>
            )}
            {item.credit && (
              <MenuItem
                onSelect={() =>
                  void navigator.clipboard
                    .writeText(item.credit!)
                    .then(() => toast.success("Credit copied", { description: item.credit! }))
                    .catch(() => toast.error("The credit couldn't be copied."))
                }
              >
                Copy the credit line
              </MenuItem>
            )}
            {item.page && (
              <MenuItem asChild>
                <a href={item.page} target="_blank" rel="noreferrer noopener">
                  Open its page
                </a>
              </MenuItem>
            )}
            {item.href && (
              <MenuItem asChild>
                <Link to={item.href}>Open in the studio</Link>
              </MenuItem>
            )}
            {item.removable && (
              <>
                <MenuSeparator />
                <MenuItem className="text-red" onSelect={onRemove}>
                  Remove from the library
                </MenuItem>
              </>
            )}
          </MenuContent>
        </Menu>
      </td>
    </tr>
  );
}

/** The library (F24): sounds with their licences and where they're used, and what the studio made. */
export function LibraryPage() {
  const library = useQuery(libraryQuery);
  const remove = useRemoveSound();
  const [type, setType] = useState<"all" | LibraryType>("all");
  const [query, setQuery] = useState("");
  const [licence, setLicence] = useState("");
  const [page, setPage] = usePage();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<LibraryItem | null>(null);
  const [video, setVideo] = useState<LibraryItem | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);

  const items = useMemo(() => library.data ?? [], [library.data]);
  const licences = useMemo(
    () =>
      [...new Map(items.flatMap((i) => (i.licence ? [[i.licence.id, i.licence.label] as const] : []))).entries()].sort((a, b) => a[1].localeCompare(b[1])), // prettier-ignore
    [items],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) =>
        (type === "all" || i.type === type) &&
        (!licence ||
          (licence === "attention"
            ? Boolean(i.licence?.problem || i.vocals)
            : licence === "studio"
              ? !i.licence
              : i.licence?.id === licence)) && // prettier-ignore
        (!q || `${i.title} ${i.byline} ${i.licence?.label ?? ""}`.toLowerCase().includes(q)),
    );
  }, [items, type, licence, query]);

  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE)));

  const play = (item: LibraryItem) => {
    if (item.type === "video") return setVideo(item);
    const player = audio.current;
    if (!player || !item.playUrl) return;
    if (playing === item.id) {
      player.pause();
      setPlaying(null);
      return;
    }
    player.src = item.playUrl;
    setElapsed(0);
    setPlaying(item.id);
    void player.play().catch(() => {
      setPlaying(null);
      toast.error(`${item.title} couldn't be played.`);
    });
  };

  const typeOptions = [
    { value: "all" as const, label: "All" },
    ...LIBRARY_TYPES.map((t) => ({
      value: t,
      label: t === "sfx" ? "Effects" : LIBRARY_TYPE_LABEL[t],
    })),
  ];

  return (
    <Page>
      <PageHeader
        title="Library"
        description="Every sound the studio may use, with its licence and where it’s used, and everything the studio has made."
        actions={
          <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>
            Add a sound
          </Button>
        }
      />
      <audio
        ref={audio}
        preload="none"
        onTimeUpdate={(e) => setElapsed(e.currentTarget.currentTime)}
        onEnded={() => setPlaying(null)}
        className="hidden"
      />

      <div className="mb-4 grid gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:items-center lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label className="relative md:col-span-2 lg:col-span-1">
          <Search
            aria-hidden
            size={16}
            strokeWidth={1.5}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-2"
          />
          <input
            type="search"
            aria-label="Search the library"
            placeholder="Search titles, creators and licences"
            className={cn(field, "w-full pl-9 placeholder:text-text-2")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label="Type"
            value={type}
            onValueChange={(t) => {
              setType(t);
              setPage(1);
            }}
            options={typeOptions}
          />
        </div>
        <select
          aria-label="Licence"
          className={field}
          value={licence}
          onChange={(e) => {
            setLicence(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Any licence</option>
          <option value="attention">Needs attention</option>
          <option value="studio">Made in the studio</option>
          {licences.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {library.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 py-2">
          <p className="text-14 text-text-2">{library.error.message}</p>
          <Button onClick={() => void library.refetch()}>Try again</Button>
        </div>
      ) : !library.data ? (
        <div className="grid gap-2" aria-busy="true" aria-label="Loading the library">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : (
        <>
          <p className="mb-2 text-13 text-text-2" aria-live="polite">
            {filtered.length === items.length
              ? summary(items)
              : `${filtered.length.toLocaleString("en-GB")} of ${items.length.toLocaleString("en-GB")} match. ${summary(filtered)}`}
          </p>
          {filtered.length ? (
            <table
              aria-label="Library"
              className="w-full table-fixed border-y border-rule text-left"
            >
              <tbody>
                {filtered.slice((current - 1) * PAGE, current * PAGE).map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    playing={playing === item.id}
                    elapsed={elapsed}
                    onPlay={() => play(item)}
                    onRemove={() => setRemoving(item)}
                  />
                ))}
              </tbody>
            </table>
          ) : (
            <p className="border-y border-rule py-4 text-14 text-text-2">
              {items.length
                ? "Nothing matches. Try another search or filter."
                : "The library is empty. Add a sound to start it."}
            </p>
          )}
          <Pagination
            label="Library pages"
            page={current}
            pageSize={PAGE}
            total={filtered.length}
            onPage={setPage}
          />
        </>
      )}

      {adding && <AddSoundDialog onClose={() => setAdding(false)} />}
      {video?.playUrl && (
        <Dialog open onOpenChange={(o) => !o && setVideo(null)}>
          <DialogContent className="top-1/2 w-[min(960px,calc(100vw-32px))] max-w-none -translate-y-1/2 p-4 sm:p-5">
            <DialogTitle className="type-heading">{video.title}</DialogTitle>
            <DialogDescription className="mt-1 text-13 text-text-2">
              {video.byline}
            </DialogDescription>
            <video
              src={video.playUrl}
              controls
              autoPlay
              playsInline
              className="mt-3 aspect-video w-full bg-stage"
            />
          </DialogContent>
        </Dialog>
      )}
      {removing && (
        <Dialog open onOpenChange={(o) => !o && setRemoving(null)}>
          <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
            <DialogTitle className="type-heading">Remove {removing.title}?</DialogTitle>
            <DialogDescription className="mt-2 text-14 text-text-2">
              The sound designer stops using it. Adding the same file again brings it back.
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
                  remove.mutate(removing.id, {
                    onSuccess: () => setRemoving(null),
                    onError: (err) => toast.error(err.message),
                  })
                }
              >
                Remove
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Page>
  );
}
