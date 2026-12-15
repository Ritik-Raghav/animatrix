import { eventsChannel, type StudioEvent } from "@animatrix/shared";
import type { Redis } from "ioredis";

export type Publish = (workspaceId: string, event: StudioEvent) => Promise<void>;

/** Adds an event to the workspace's Redis stream, read by the API's SSE route (F23). */
export const redisPublisher =
  (redis: Redis): Publish =>
  async (workspaceId, event) => {
    await redis
      .xadd(eventsChannel(workspaceId), "MAXLEN", "~", "200", "*", "event", JSON.stringify(event))
      .catch(() => undefined);
  };
