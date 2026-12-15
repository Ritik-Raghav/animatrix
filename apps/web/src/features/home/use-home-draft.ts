import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ComposerMode, VideoFormat, SceneTemplate, QueuedTopic } from "./types";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Set when another screen sends a topic to the Home composer. */
    focusComposer?: boolean;
  }
}

interface HomeDraft {
  mode: ComposerMode;
  format: VideoFormat;
  topic: string;
  script: string;
  template: SceneTemplate | null;
  /** The Topic queue item the topic came from, so a project started from it takes it. */
  topicId: string | null;
}
const draftKey = ["home", "draft"];
const emptyDraft: HomeDraft = {
  mode: "topic",
  format: "explainer",
  topic: "",
  script: "",
  template: null,
  topicId: null,
};

/**
 * The Home draft, shared by every screen that feeds the composer (the topic queue does).
 * In memory only: pasted scripts never go to browser storage.
 */
export function useHomeDraft() {
  const client = useQueryClient();
  const { data: draft } = useQuery({
    queryKey: draftKey,
    queryFn: () => emptyDraft,
    initialData: emptyDraft,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const read = () => client.getQueryData<HomeDraft>(draftKey) ?? emptyDraft;
  function update(changes: Partial<HomeDraft>) {
    client.setQueryData(draftKey, { ...read(), ...changes });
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
