import { loadRootEnvFile } from "@animatrix/shared/env";
import { defineConfig } from "prisma/config";

loadRootEnvFile(import.meta.dirname);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // `prisma generate` doesn't connect, so a placeholder is fine when DATABASE_URL is unset (CI).
    url: process.env.DATABASE_URL ?? "postgresql://animatrix:animatrix@localhost:55432/animatrix",
  },
});
