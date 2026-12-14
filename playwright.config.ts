import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a running Animatrix (the Docker stack in CI, `bun run dev` locally).
 *   E2E_BASE_URL  where the web app is (default http://localhost:5173)
 *   E2E_BROWSER   "chrome" uses the installed Google Chrome; "chromium" uses Playwright's build (CI)
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const channel = process.env.E2E_BROWSER === "chromium" ? undefined : "chrome";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "mobile", use: { ...devices["Pixel 7"], ...(channel ? { channel } : {}) } },
  ],
});
