import {
  studioEventSchema,
  type ClipView,
  type ProjectView,
  type SpeechView,
} from "@animatrix/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useNotificationAlerts } from "@/features/notifications/use-notification-alerts";

/**
 * Live updates over SSE (F23): every event from the server refreshes the queries it touches,
 * so Home, Projects, the open project and Jobs stay current without polling. The browser
 * reconnects by itself and sends `Last-Event-ID`, so nothing is missed.
 */
export function useLiveEvents() {
  const client = useQueryClient();
  const onNotification = useNotificationAlerts();
  const notify = useRef(onNotification);
  useEffect(() => {
    notify.current = onNotification;
  });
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
      if (event.data.type === "notification") {
        if (event.data.notification) notify.current(event.data.notification);
        return;
      }
      const { projectId, clipId, speechId, step, state, progress, phase } = event.data;
      // A standalone speech: the same, for the Text to speech pages.
      if (speechId) {
        const key = ["speech", speechId];
        if (state === "running" && progress !== undefined) {
          let found = false;
          client.setQueryData<SpeechView>(key, (speech) => {
            if (!speech?.job || speech.job.id !== event.data.jobId) return speech;
            found = true;
            return {
              ...speech,
              job: { ...speech.job, state: "running", progress, phase: phase ?? speech.job.phase },
            };
          });
          if (found) return;
        }
        void client.invalidateQueries({ queryKey: key });
        void client.invalidateQueries({ queryKey: ["speech", "list"] });
        void client.invalidateQueries({ queryKey: ["jobs"] });
        return;
      }
      // A standalone animation: move its bar in place, refresh it when its job changes state.
      if (clipId) {
        const key = ["clips", clipId];
        if (state === "running" && progress !== undefined) {
          let found = false;
          client.setQueryData<ClipView>(key, (clip) => {
            if (!clip?.job || clip.job.id !== event.data.jobId) return clip;
            found = true;
            return {
              ...clip,
              job: { ...clip.job, state: "running", progress, phase: phase ?? clip.job.phase },
            };
          });
          if (found) return;
        }
        void client.invalidateQueries({ queryKey: key });
        void client.invalidateQueries({ queryKey: ["clips", "list"] });
        void client.invalidateQueries({ queryKey: ["jobs"] });
        return;
      }
      // A progress tick moves the bar in place rather than reloading the whole project.
      if (projectId && step && state === "running" && progress !== undefined) {
        let found = false;
        client.setQueryData<ProjectView>(["projects", projectId], (project) => {
          if (!project) return project;
          return {
            ...project,
            steps: project.steps.map((s) => {
              if (s.kind !== step || !s.job || s.job.id !== event.data.jobId) return s;
              found = s.state === "running";
              return { ...s, job: { ...s.job, progress, phase: phase ?? s.job.phase } };
            }),
          };
        });
        if (found) return;
      }
      if (projectId) projects.add(projectId);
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
