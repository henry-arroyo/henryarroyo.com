import type { Page } from "@playwright/test";

export const lensOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.lens);
export const savedLens = async (page: Page) => (await page.context().cookies()).find((c) => c.name === "lens")?.value;
export async function chooseLens(page: Page, lens: string) {
  await page.locator("[data-lens-menu] summary").click();
  await page.locator(`.lens-panel [data-set-lens="${lens}"]`).click();
  await page.waitForFunction((l) => document.documentElement.dataset.lens === l, lens);
  await page.waitForTimeout(350);
}
