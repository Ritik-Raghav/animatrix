import { useEffect, useRef, useState, type PointerEvent } from "react";

export function useQueueDrag(move: (from: number, to: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const pointer = useRef<{ id: number; from: number; x: number; y: number; moved: boolean } | null>(
    null,
  );
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);

  function cancel() {
    pointer.current = null;
    setDrag(null);
  }

  function destination(x: number, y: number) {
    const element = list.current;
    if (!element) return -1;
    const bounds = element.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return -1;
    return Array.from(element.children).findIndex((row) => row.getBoundingClientRect().bottom >= y);
  }

  function start(e: PointerEvent<HTMLDivElement>, from: number) {
    if (!e.isPrimary || e.button !== 0 || pointer.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = { id: e.pointerId, from, x: e.clientX, y: e.clientY, moved: false };
    setDrag({ from, to: from });
  }
  function track(e: PointerEvent<HTMLDivElement>) {
    const active = pointer.current;
    if (!active || active.id !== e.pointerId) return;
    if (!active.moved && Math.hypot(active.x - e.clientX, active.y - e.clientY) < 4) return;
    active.moved = true;
    active.x = e.clientX;
    active.y = e.clientY;
    const to = destination(active.x, active.y);
    setDrag((old) => (old?.to === to ? old : { from: active.from, to }));
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const active = pointer.current;
    if (!active || active.id !== e.pointerId) return;
    const to = destination(e.clientX, e.clientY);
    cancel();
    if (active.moved && to >= 0) move(active.from, to);
  }
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    let frame: number;
    const scroll = () => {
      const active = pointer.current;
      if (!active) return;
      const speed = active.y < 64 ? -10 : active.y > window.innerHeight - 64 ? 10 : 0;
      if (active.moved && speed) {
        window.scrollBy(0, speed);
        const to = destination(active.x, active.y);
        setDrag((old) => (old?.to === to ? old : { from: active.from, to }));
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
    };
  }, [dragging]);
  return { list, drag, start, track, finish, cancel };
}
