import { defineConfig } from "vitest/config";

// Integration tests start real Postgres and Redis containers (Testcontainers), so they need Docker.
export default defineConfig({
  test: {
    include: ["test/**/*.int.test.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
