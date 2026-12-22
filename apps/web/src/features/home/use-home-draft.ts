import {
  GENRE_IDS,
  LENGTH_IDS,
  TONE_IDS,
  VIDEO_FORMATS,
  type Genre,
  type Tone,
  type VideoLength,
} from "@animatrix/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { STORAGE_KEYS, storage } from "@/lib/storage";
import type { ComposerMode, VideoFormat, QueuedTopic } from "./types";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Set when another screen sends a topic to the Home composer. */
    focusComposer?: boolean;
  }
}

interface HomeDraft {
  mode: ComposerMode;
  format: VideoFormat;
  length: VideoLength;
  genre: Genre;
  tone: Tone;
  topic: string;
  script: string;
  /** The Topic queue item the topic came from, so a project started from it takes it. */
  topicId: string | null;
}
const draftKey = ["home", "draft"];

/** The kind of video last chosen, kept in this browser: most people make one kind. */
const directionSchema = z.object({
  format: z.enum(VIDEO_FORMATS).catch("explainer"),
  length: z.enum(LENGTH_IDS).catch("full"),
  genre: z.enum(GENRE_IDS).catch("general"),
  tone: z.enum(TONE_IDS).catch("curious"),
});
function lastDirection() {
  try {
    return directionSchema.parse(JSON.parse(storage.get(STORAGE_KEYS.direction) ?? "{}"));
  } catch {
    return directionSchema.parse({});
  }
}
const emptyDraft = (): HomeDraft => ({
  mode: "topic",
  ...lastDirection(),
  topic: "",
  script: "",
  topicId: null,
});

/**
 * The Home draft, shared by every screen that feeds the composer (the topic queue does).
 * In memory only: topics and pasted scripts never go to browser storage.
 */
export function useHomeDraft() {
  const client = useQueryClient();
  const { data: draft } = useQuery({
    queryKey: draftKey,
    queryFn: emptyDraft,
    initialData: emptyDraft,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const read = () => client.getQueryData<HomeDraft>(draftKey) ?? emptyDraft();
  function update(changes: Partial<HomeDraft>) {
    const next = { ...read(), ...changes };
    client.setQueryData(draftKey, next);
    storage.set(STORAGE_KEYS.direction, JSON.stringify(directionSchema.parse(next)));
  }
  const takeTopic = (topic: QueuedTopic) => {
    const separator = /[.!?…]$/u.test(topic.title) ? " " : ". ";
    const text = topic.hook ? topic.title + separator + topic.hook : topic.title;
    const previous = read().topic;
    if (previous.trim() && previous !== text) {
      toast("Topic replaced", {
        id: "topic-replacement",
        action: {
          label: "Undo",
          onClick: () => {
            if (read().topic === text) update({ topic: previous });
          },
        },
      });
    }
    update({ mode: "topic", topic: text, topicId: topic.id });
  };
  return { draft, update, takeTopic };
}
