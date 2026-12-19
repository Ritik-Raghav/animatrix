import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";

const SLIDE = "transform var(--dur-base) var(--ease-out)";

/** Where a row sits in the list, ignoring any transform on it. */
interface Slot {
  top: number;
  height: number;
}

interface Pointer {
  id: number;
  from: number;
  /** Where the press started, in page coordinates, so scrolling while dragging is counted. */
  startY: number;
  y: number;
  moved: boolean;
  slots: Slot[];
  row: HTMLElement;
}

/** The row's vertical offset right now, part-way through a transition included. */
function translateY(el: HTMLElement) {
  const t = getComputedStyle(el).transform;
  return t && t !== "none" ? new DOMMatrixReadOnly(t).m42 : 0;
}

/**
 * Reorders the queue by dragging a row's frame. The row lifts and follows the pointer, the
 * rows it passes slide out of its way, and on release it glides into its new place (FLIP), as
 * do rows moved with the arrow buttons. Escape or leaving the window puts it back.
 */
export function useQueueDrag(ids: string[], move: (from: number, to: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const pointer = useRef<Pointer | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; shift: number } | null>(null);
  /** Rows' natural tops after the last render, and their on-screen tops when a drag ends. */
  const placed = useRef(new Map<string, number>());
  const released = useRef<Map<string, number> | null>(null);
  const order = ids.join(",");
  const lastOrder = useRef(order);

  const rows = () => Array.from(list.current?.children ?? []) as HTMLElement[];

  /** Remembers where every row is on screen, so the next render can glide from there. */
  function release() {
    released.current = new Map(
      rows().map((el) => [el.dataset.id ?? "", el.offsetTop + translateY(el)]),
    );
  }

  function target(active: Pointer) {
    const { from, slots } = active;
    const self = slots[from]!;
    const first = slots[0]!,
      last = slots.at(-1)!;
    // Keep the row within the list, give or take half a row.
    const min = first.top - self.top - self.height / 2;
    const max = last.top + last.height - self.top - self.height / 2;
    const dy = Math.min(max, Math.max(min, active.y - active.startY));
    const centre = self.top + self.height / 2 + dy;
    let to = from;
    slots.forEach((s, j) => {
      const mid = s.top + s.height / 2;
      if (j > from && centre > mid) to++;
      if (j < from && centre < mid) to--;
    });
    return { dy, to };
  }

  function follow(active: Pointer) {
    const { dy, to } = target(active);
    active.row.style.transform = `translate3d(0, ${Math.round(dy)}px, 0)`;
    setDrag((old) => (old?.to === to ? old : { from: active.from, to, shift: old?.shift ?? 0 }));
  }

  function end(commit: boolean) {
    const active = pointer.current;
    if (!active) return;
    pointer.current = null;
    const to = commit && active.moved ? target(active).to : active.from;
    release();
    setDrag(null);
    if (to !== active.from) move(active.from, to);
  }
  const cancel = () => end(false);

  function start(e: PointerEvent<HTMLDivElement>, from: number) {
    if (!e.isPrimary || e.button !== 0 || pointer.current) return;
    const row = rows()[from];
    if (!row) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const y = e.clientY + window.scrollY;
    pointer.current = {
      id: e.pointerId,
      from,
      startY: y,
      y,
      moved: false,
      slots: rows().map((el) => ({ top: el.offsetTop, height: el.offsetHeight })),
      row,
    };
    setDrag({ from, to: from, shift: row.offsetHeight });
  }
  function track(e: PointerEvent<HTMLDivElement>) {
    const active = pointer.current;
    if (!active || active.id !== e.pointerId) return;
    const y = e.clientY + window.scrollY;
    if (!active.moved && Math.abs(y - active.startY) < 4) return;
    active.moved = true;
    active.y = y;
    follow(active);
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id === e.pointerId) end(true);
  }

  /** The style for row `i` while a drag is on: lifted, sliding aside, or still. */
  function rowStyle(i: number): CSSProperties | undefined {
    if (!drag) return undefined;
    if (i === drag.from) return { transition: "none" };
    const { from, to, shift } = drag;
    const y = from < i && i <= to ? -shift : to <= i && i < from ? shift : 0;
    return { transform: y ? `translate3d(0, ${y}px, 0)` : undefined, transition: SLIDE };
  }

  // FLIP: after a drop, a cancel or an arrow move, start each row where it was on screen and
  // glide it to its new place.
  useLayoutEffect(() => {
    const from = released.current ?? (order !== lastOrder.current ? placed.current : null);
    released.current = null;
    lastOrder.current = order;
    const els = rows();
    if (from) {
      const moving: HTMLElement[] = [];
      for (const el of els) {
        const was = from.get(el.dataset.id ?? "");
        const delta = was === undefined ? 0 : was - el.offsetTop;
        if (delta) {
          el.style.transition = "none";
          el.style.transform = `translate3d(0, ${delta}px, 0)`;
          moving.push(el);
        } else if (!pointer.current) el.style.transform = "";
      }
      if (moving.length) {
        void list.current?.offsetHeight; // Apply the start positions before gliding.
        for (const el of moving) {
          el.style.transition = SLIDE;
          el.style.transform = "";
        }
      }
    }
    placed.current = new Map(els.map((el) => [el.dataset.id ?? "", el.offsetTop]));
  });

  const onCancel = useEffectEvent(cancel);
  const onFollow = useEffectEvent(follow);
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", onCancel);
    let frame: number;
    const scroll = () => {
      const active = pointer.current;
      if (!active) return;
      const screenY = active.y - window.scrollY;
      const edge = 72;
      // Faster the closer the pointer is to the edge.
      const speed =
        screenY < edge
          ? -Math.ceil((edge - screenY) / 6)
          : screenY > window.innerHeight - edge
            ? Math.ceil((screenY - window.innerHeight + edge) / 6)
            : 0;
      if (active.moved && speed) {
        const before = window.scrollY;
        window.scrollBy(0, speed);
        active.y += window.scrollY - before;
        onFollow(active);
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", onCancel);
    };
  }, [dragging]);

  return { list, drag, start, track, finish, cancel, rowStyle };
}
