import { expect, test } from "@playwright/test";

test("touch: choose a star, read it, go back, and scroll over the map", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/");
  await page.locator('[data-star="music"]').tap();
  await expect(page.locator("[data-detail] h2")).toHaveText("Music");
  await expect(page.locator("[data-detail] h2")).toBeInViewport();
  await page.locator("[data-detail] .back").tap();
  await expect(page.locator("[data-intro]")).toBeVisible();
  expect(await page.locator("[data-chart]").evaluate((el) => getComputedStyle(el).touchAction)).not.toBe("none");
});

test("the game works by touch", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/?lens=performer");
  await page.getByRole("button", { name: "Keep this lens" }).tap();
  for (const id of ["ensemble", "coordination", "resilience", "security"]) await page.locator(`[data-move="${id}"]`).tap();
  await expect(page.locator(".game h1")).toContainText("You made it to Security");
});
