import type { Database } from "@animatrix/db";
import { channelProfile, updateChannelBodySchema } from "@animatrix/shared";
import { Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import { resolveWorkspace } from "../ai/workspace";

export interface ChannelRouteDeps {
  db: Database;
  mode: "full" | "demo";
}

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

/**
 * The channel profile (F02): the audience, house rules, spelling, pace, length and subscribe line
 * that every step reads. It shares `Workspace.profile` with the voice settings and the script's
 * dictionary, so a save only touches its own fields.
 */
export function channelRouter({ db, mode }: ChannelRouteDeps): Router {
  const router = Router();
  if (mode === "demo") return router;
  const path = "/workspaces/:workspaceId/channel";

  router.get(path, async (req, res) => {
    const { profile } = await db.workspace.findUniqueOrThrow({
      where: { id: workspaceOf(req) },
      select: { profile: true },
    });
    res.set("Cache-Control", "no-store").json(channelProfile(profile));
  });

  router.put(path, async (req, res) => {
    const id = workspaceOf(req);
    const body = updateChannelBodySchema.parse(req.body);
    const saved = await db.$transaction(async (tx) => {
      const row = await tx.workspace.findUniqueOrThrow({
        where: { id },
        select: { profile: true },
      });
      const profile = z.record(z.string(), z.unknown()).catch({}).parse(row.profile);
      // Null clears a field back to its default.
      const next = Object.fromEntries(
        Object.entries({ ...profile, ...body }).filter(([, v]) => v !== null && v !== undefined),
      );
      return tx.workspace.update({
        where: { id },
        data: { profile: next },
        select: { profile: true },
      });
    });
    res.json(channelProfile(saved.profile));
  });

  return router;
}
