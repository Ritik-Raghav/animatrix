import type { PromptDirection } from "@animatrix/ai";
import type { Database } from "@animatrix/db";
import {
  channelProfile,
  scriptSettings,
  type ChannelProfile,
  type Direction,
  type ScriptSettings,
  type StepKind,
  type VideoFormat,
} from "@animatrix/shared";

/**
 * What a step's prompt needs to know: the video's genre, tone and length from its brief, and the
 * channel's audience and rules from the workspace. Lessons saved from earlier videos join the
 * house rules on the steps they apply to.
 */
export async function directionFor(
  db: Database,
  workspaceId: string,
  brief: Direction & { format: VideoFormat },
  step: StepKind,
): Promise<{ direction: PromptDirection; channel: ChannelProfile; settings: ScriptSettings }> {
  const [workspace, lessons] = await Promise.all([
    db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { profile: true } }),
    db.lesson.findMany({
      where: { workspaceId, OR: [{ appliesTo: { has: step } }, { appliesTo: { isEmpty: true } }] },
      select: { text: true },
      orderBy: { createdAt: "asc" },
      take: 30,
    }),
  ]);
  const channel = channelProfile(workspace.profile);
  const { genre, tone, length, format } = brief;
  return {
    channel,
    settings: scriptSettings(workspace.profile),
    direction: {
      genre,
      tone,
      length,
      format,
      audience: channel.audience,
      houseRules: [...channel.houseRules, ...lessons.map((l) => l.text)],
    },
  };
}
