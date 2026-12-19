import { useEffect, useState } from "react";

/** The search text once typing pauses (250 ms), so a server search runs once per pause. */
export function useDeferredSearch(text: string, delay = 250): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    if (text === settled) return;
    const timer = setTimeout(() => setSettled(text), text ? delay : 0);
    return () => clearTimeout(timer);
  }, [text, settled, delay]);
  return settled;
}
