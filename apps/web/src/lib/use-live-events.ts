import { studioEventSchema } from "@animatrix/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/**
 * Live updates over SSE (F23): every event from the server refreshes the queries it touches,
 * so Home, Projects, the open project and Jobs stay current without polling. The browser
 * reconnects by itself and sends `Last-Event-ID`, so nothing is missed.
 */
export function useLiveEvents() {
  const client = useQueryClient();
  useEffect(() => {
    if (import.meta.env.MODE === "test" || typeof EventSource === "undefined") return;
    const source = new EventSource("/api/v1/workspaces/current/events");
    const projects = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    source.onmessage = (message: MessageEvent<string>) => {
      let data: unknown;
      try {
        data = JSON.parse(message.data);
      } catch {
        return;
      }
      const event = studioEventSchema.safeParse(data);
      if (!event.success) return;
      if (event.data.projectId) projects.add(event.data.projectId);
      // Several events arrive together when a step finishes: refresh once.
      clearTimeout(timer);
      timer = setTimeout(() => {
        void client.invalidateQueries({ queryKey: ["studio"] });
        void client.invalidateQueries({ queryKey: ["jobs"] });
        for (const id of projects) void client.invalidateQueries({ queryKey: ["projects", id] });
        projects.clear();
      }, 150);
    };
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [client]);
}
