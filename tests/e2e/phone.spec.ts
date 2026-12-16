import { expect, test, type Page } from "@playwright/test";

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

type Finger = [x: number, y: number];

/** Real touch input, so the browser decides what scrolls and what reaches the map. */
async function swipe(page: Page, from: Finger[], to: Finger[], steps = 12) {
  const client = await page.context().newCDPSession(page);
  const points = (t: number) => from.map(([x, y], id) => ({ id, x: x + (to[id]![0] - x) * t, y: y + (to[id]![1] - y) * t }));
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(0) });
  for (let i = 1; i <= steps; i++) {
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(i / steps) });
    await page.waitForTimeout(16);
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(400);
}

const center = async (page: Page, id: string): Promise<Finger> => {
  const box = (await page.locator(`[data-star="${id}"]`).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const gap = (a: Finger, b: Finger) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("touch: a sideways drag moves the stars, even when it starts on one", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/");
  await page.waitForTimeout(500);
  const before = await center(page, "music");
  await swipe(page, [before], [[before[0] + (before[0] > 200 ? -90 : 90), before[1] + 10]]);
  const after = await center(page, "music");
  expect(Math.abs(after[0] - before[0])).toBeGreaterThan(50);
  await expect(page.locator("[data-intro]")).toBeVisible();
  // The drag must not swallow the next real tap.
  await page.locator('[data-star="music"]').tap();
  await expect(page.locator("[data-detail] h2")).toHaveText("Music");
});

test("touch: two fingers zoom the map and not the page", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/");
  await page.waitForTimeout(500);
  const box = (await page.locator("[data-chart]").boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + Math.min(box.height, 300) / 2];
  const before = gap(await center(page, "music"), await center(page, "leadership"));
  await swipe(page, [[x - 30, y], [x + 30, y]], [[x - 70, y], [x + 70, y]]);
  expect(gap(await center(page, "music"), await center(page, "leadership"))).toBeGreaterThan(before * 1.5);
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
});

test("touch: an upward swipe over the map scrolls the page and does not drag the stars", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/");
  await page.waitForTimeout(500);
  const box = (await page.locator("[data-chart]").boundingBox())!;
  const place = () => page.locator('[data-star="music"]').evaluate((el): Finger => {
    const { e, f } = new DOMMatrix((el as HTMLElement).style.transform);
    return [e, f];
  });
  const before = await place();
  await swipe(page, [[200, box.y + 200]], [[205, box.y - 50]]);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(80);
  // A little drift is the parallax. A drag would be 250 pixels.
  expect(gap(await place(), before)).toBeLessThan(15);
});

test("touch: pressing a star draws no box, and the glow does not stick", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/");
  const star = page.locator('[data-star="music"]');
  expect(await star.evaluate((el) => getComputedStyle(el).getPropertyValue("-webkit-tap-highlight-color"))).toBe("rgba(0, 0, 0, 0)");
  await star.tap();
  await page.locator("[data-detail] .back").tap();
  await expect(page.locator("[data-intro]")).toBeVisible();
  await expect(star.locator(".dot")).toHaveCSS("transform", "none");
});
