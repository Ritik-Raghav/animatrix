import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DB_PACKAGE = fileURLToPath(new URL("../../../packages/db", import.meta.url));

/** Applies the real migrations to a test database, exactly as the release step does. */
export function migrate(connectionString: string): void {
  execFileSync("bun", ["x", "prisma", "migrate", "deploy"], {
    cwd: DB_PACKAGE,
    env: { ...process.env, DATABASE_URL: connectionString },
    stdio: "pipe",
  });
}
