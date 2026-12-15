import type { Database } from "@animatrix/db";
import type { WorkspaceView } from "@animatrix/shared";

/**
 * Until accounts arrive (M1), one built-in workspace owns providers and stage settings
 * (ARCHITECTURE.md section 7.4a). Routes already take `:workspaceId`; M1 replaces this check
 * with a membership lookup.
 */
export const LOCAL_WORKSPACE: WorkspaceView = {
  id: "00000000-0000-7000-8000-000000000001",
  name: "Local studio",
};

export async function ensureLocalWorkspace(db: Database): Promise<void> {
  await db.workspace.upsert({
    where: { id: LOCAL_WORKSPACE.id },
    create: LOCAL_WORKSPACE,
    update: {},
  });
}

/** `current` is an alias for the workspace the caller is working in. */
export function resolveWorkspace(param: string | undefined): string | undefined {
  if (param === "current" || param === LOCAL_WORKSPACE.id) return LOCAL_WORKSPACE.id;
  return undefined;
}
