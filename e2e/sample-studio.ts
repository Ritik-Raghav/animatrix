import type { Page } from "@playwright/test";

/**
 * Runs Home, Projects and the Topic queue on their sample data instead of the projects API,
 * so screen tests never write to the developer's database (the one-time queue import runs in
 * the first browser that opens Home on the API).
 */
export async function useSampleStudio(page: Page) {
  await page.addInitScript(() => localStorage.setItem("animatrix:studio-source", "sample"));
}
