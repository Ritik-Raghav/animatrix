import type { NotificationKind, NotificationView } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { formatWhen, notificationsQuery, targetOf, useMarkRead } from "./notifications-api";

/** What kind of news it is, in form as well as words (DESIGN.md section 2.4). */
function KindMark({ kind }: { kind: NotificationKind }) {
  if (kind === "failed")
    // The key: a 45° square in red, for errors.
    return <span aria-hidden className="mt-1.5 size-2 shrink-0 rotate-45 bg-red" />;
  return (
    <span
      aria-hidden
      className={cn(
        "mt-1.5 size-2 shrink-0 rounded-mark",
        kind === "checkpoint" ? "bg-amber" : "bg-green",
      )}
    />
  );
}

const KIND_LABEL: Record<NotificationKind, string> = {
  checkpoint: "Waiting for you",
  render: "Done",
  finished: "Done",
  failed: "Failed",
};

function Row({ n, onOpen }: { n: NotificationView; onOpen: (n: NotificationView) => void }) {
  const target = targetOf(n);
  const body = (
    <>
      <KindMark kind={n.kind} />
      <span className="min-w-0">
        <span className="sr-only">
          {KIND_LABEL[n.kind]}
          {n.read ? "" : ", unread"}:{" "}
        </span>
        <span
          className={cn("block truncate text-14", n.read ? "text-text-2" : "font-medium text-text")}
        >
          {n.title}
        </span>
        <span className="block truncate text-13 text-text-2">{n.subject}</span>
        {n.detail && <span className="mt-1 line-clamp-2 text-13 text-text-2">{n.detail}</span>}
      </span>
      <span className="flex items-center gap-2 pt-0.5">
        <time
          dateTime={n.createdAt}
          className="type-meta whitespace-nowrap tabular-nums text-text-2"
        >
          {formatWhen(n.createdAt)}
        </time>
        <span
          aria-hidden
          className={cn("size-1.5 shrink-0 rounded-mark", n.read ? "bg-transparent" : "bg-blue")}
        />
      </span>
    </>
  );
  const row =
    "grid w-full grid-cols-[8px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-2.5 text-left transition-colors duration-120 hover:bg-panel-2 focus-visible:bg-panel-2";
  return (
    <li className="border-b border-rule last:border-0">
      {target ? (
        <Link {...target} className={row} onClick={() => onOpen(n)}>
          {body}
        </Link>
      ) : (
        <button type="button" className={row} onClick={() => onOpen(n)}>
          {body}
        </button>
      )}
    </li>
  );
}

/** The header's bell (F25): the latest notifications, newest first, with an unread mark. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const list = useQuery(notificationsQuery);
  const { mutate: markRead } = useMarkRead();
  const unread = list.data?.unread ?? 0;

  const onOpen = (n: NotificationView) => {
    if (!n.read) markRead([n.id]);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content="Notifications" disabled={open}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
            icon={<Bell />}
          >
            {unread > 0 && (
              <span
                aria-hidden
                data-testid="unread-mark"
                className="absolute right-2 top-2 size-2 rounded-mark bg-blue ring-2 ring-bg"
              />
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent
        align="end"
        aria-label="Notifications"
        className="flex max-h-[min(32rem,calc(100dvh-5rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden"
      >
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-rule pl-4 pr-2">
          <h2 className="type-label">Notifications</h2>
          <Button variant="ghost" size="sm" disabled={!unread} onClick={() => markRead(undefined)}>
            Mark all read
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {list.isPending ? (
            <div className="grid gap-4 px-4 py-4" aria-label="Loading notifications">
              {[0, 1, 2].map((i) => (
                <div key={i} className="grid grid-cols-[8px_1fr] gap-3">
                  <Skeleton className="mt-1.5 size-2" />
                  <div className="grid gap-1.5">
                    <Skeleton className="h-3.5 w-3/5" />
                    <Skeleton className="h-3 w-2/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : list.isError ? (
            <div className="px-4 py-5">
              <p className="text-14 text-text">Couldn’t load notifications.</p>
              <p className="mt-1 text-13 text-text-2">
                Check that the API is running, then try again.
              </p>
              <Button size="sm" className="mt-3" onClick={() => void list.refetch()}>
                Try again
              </Button>
            </div>
          ) : list.data.notifications.length === 0 ? (
            <div className="px-4 py-5">
              <p className="text-14 text-text">Nothing yet</p>
              <p className="mt-1 max-w-[34ch] text-13 text-text-2">
                You’ll hear here when a step is ready for review, a render finishes or a job fails.
              </p>
            </div>
          ) : (
            <ul>
              {list.data.notifications.map((n) => (
                <Row key={n.id} n={n} onOpen={onOpen} />
              ))}
            </ul>
          )}
        </div>
        <div className="shrink-0 border-t border-rule px-1 py-1.5">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/settings" hash="notifications" onClick={() => setOpen(false)}>
              Notification settings
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
