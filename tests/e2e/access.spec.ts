import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = ["/", "/?node=technology", "/?lens=professional", "/?lens=engineer", "/?lens=musician", "/?lens=thinker", "/?lens=performer", "/about/", "/contents/", "/preferences/", "/stories/little-cities/", "/questions/space-inside-a-room/?lens=engineer", "/work/tessitura/?lens=professional", "/lab/homelab/?lens=musician", "/lab/switch-lan/", "/recordings/because/"];

for (const path of pages) {
  test(`no accessibility violations on ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await page.waitForTimeout(300);
    // Stars outside the current neighborhood are dimmed on purpose; the panel lists every neighbor in full contrast.
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude(".has-focus .star").analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`)).toEqual([]);
  });
}

test("reduced motion stops animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.dataset.motion)).toBe("reduced");
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
});

test("200% text does not cut content off", async ({ page }) => {
  for (const path of ["/", "/?lens=professional", "/?lens=engineer", "/?lens=musician", "/?lens=thinker", "/?lens=performer", "/stories/little-cities/"]) {
    await page.goto(path);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.waitForTimeout(200);
    const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(scroll, path).toBeLessThanOrEqual(width! + 1);
  }
});
