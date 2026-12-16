import type { Page } from "@playwright/test";
import { fixture, prepare } from "./narration.ts";

export default async function stub(page: Page) {
  const { project, step } = fixture();
  Object.assign(step, { state: "ready", current: null });
  await prepare(page, project);
  await page.addInitScript((mode) => {
    const observer = new MutationObserver(() => {
      const button = Array.from(document.querySelectorAll("button[aria-pressed]")).find(
        (b) => b.textContent === mode,
      );
      if (button instanceof HTMLButtonElement) {
        observer.disconnect();
        button.click();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  }, process.env.QA_SOURCE ?? "Record");
}
