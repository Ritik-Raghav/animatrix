import { eventsChannel, studioEventSchema, type StudioEvent } from "@animatrix/shared";
import type { Redis } from "ioredis";

/** Live events for one workspace (F23). */
export interface EventBus {
  publish(workspaceId: string, event: StudioEvent): Promise<void>;
  /**
   * Calls `onEvent` for every event after `lastId` (replayed first, then live) until the
   * returned function is called.
   */
  subscribe(
    workspaceId: string,
    lastId: string | undefined,
    onEvent: (id: string, event: StudioEvent) => void,
  ): () => void;
}

/** How many events Redis keeps per workspace for replay after a reconnect (F23-T04). */
export const REPLAY_LENGTH = 200;

/**
 * Events go into a Redis stream, so ids are ordered and a browser that reconnects with
 * `Last-Event-ID` gets what it missed. Each subscriber reads with its own blocking connection.
 */
export function redisEventBus(redis: Redis): EventBus {
  return {
    async publish(workspaceId, event) {
      await redis.xadd(
        eventsChannel(workspaceId),
        "MAXLEN",
        "~",
        String(REPLAY_LENGTH),
        "*",
        "event",
        JSON.stringify(event),
      );
    },
    subscribe(workspaceId, lastId, onEvent) {
      const reader = redis.duplicate();
      reader.on("error", () => undefined);
      let open = true;
      let cursor = lastId && /^\d+-\d+$/.test(lastId) ? lastId : "$";
      void (async () => {
        while (open) {
          try {
            const res = await reader.xread(
              "BLOCK",
              15_000,
              "STREAMS",
              eventsChannel(workspaceId),
              cursor,
            );
            for (const [, entries] of res ?? []) {
              for (const [id, fields] of entries) {
                cursor = id;
                const parsed = studioEventSchema.safeParse(JSON.parse(fields[1] ?? "null"));
                if (parsed.success && open) onEvent(id, parsed.data);
              }
            }
          } catch {
            if (open) await new Promise((r) => setTimeout(r, 1_000));
          }
        }
      })();
      return () => {
        open = false;
        reader.disconnect();
      };
    },
  };
}

/** An in-memory bus for tests and for running without Redis. */
export function memoryEventBus(): EventBus & { events: StudioEvent[] } {
  const listeners = new Set<(id: string, e: StudioEvent) => void>();
  const events: StudioEvent[] = [];
  return {
    events,
    publish(_workspaceId, event) {
      events.push(event);
      for (const l of listeners) l(String(events.length), event);
      return Promise.resolve();
    },
    subscribe(_workspaceId, lastId, onEvent) {
      events
        .slice(Number(lastId ?? events.length))
        .forEach((e, i) => onEvent(String(Number(lastId ?? 0) + i + 1), e));
      listeners.add(onEvent);
      return () => listeners.delete(onEvent);
    },
  };
}
