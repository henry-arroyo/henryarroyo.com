import { expect, test } from "@playwright/test";
import { chooseLens, lensOf, savedLens } from "./helpers";

const titles = { explorer: "Henry Arroyo", professional: "Henry Arroyo", engineer: "Trace a problem", musician: "From the school band", thinker: "What happens to the space", performer: "Trombone to Security" };

test("each lens has its own front page, with one visible h1", async ({ page }) => {
  await page.goto("/");
  for (const [lens, title] of Object.entries(titles)) {
    if (lens !== "explorer") await chooseLens(page, lens);
    await expect(page.locator("h1:visible")).toHaveCount(1);
    await expect(page.locator("h1:visible")).toContainText(title);
  }
});

test("choosing a lens persists across pages and reloads", async ({ page }) => {
  await page.goto("/?lens=thinker");
  await chooseLens(page, "engineer");
  expect(page.url()).not.toContain("lens=");
  expect(await savedLens(page)).toBe("engineer");
  const cookie = (await page.context().cookies()).find((c) => c.name === "lens")!;
  expect(cookie.sameSite).toBe("Lax");
  await page.goto("/about/");
  expect(await lensOf(page)).toBe("engineer");
  await page.reload();
  expect(await lensOf(page)).toBe("engineer");
});

test("a shared lens is temporary, follows links, and can be kept", async ({ page }) => {
  await page.goto("/");
  await chooseLens(page, "professional");
  await page.goto("/?lens=thinker");
  expect(await lensOf(page)).toBe("thinker");
  expect(await savedLens(page)).toBe("professional");
  await page.getByRole("link", { name: "About", exact: true }).click();
  await page.waitForURL(/about/);
  expect(await lensOf(page)).toBe("thinker");
  expect(await savedLens(page)).toBe("professional");
  await page.getByRole("button", { name: "Use mine" }).click();
  expect(await lensOf(page)).toBe("professional");
  await page.goBack();
  expect(await lensOf(page)).toBe("thinker");
  expect(await savedLens(page)).toBe("professional");
  await page.getByRole("button", { name: "Keep this lens" }).click();
  expect(await savedLens(page)).toBe("thinker");
  expect(page.url()).not.toContain("lens=");
});

test("invalid URL values are ignored", async ({ page }) => {
  await page.goto("/?lens=wizard&node=atlantis");
  expect(await lensOf(page)).toBe("explorer");
  await expect(page.locator("[data-intro]")).toBeVisible();
  await expect(page.locator(".shared-lens")).toBeHidden();
});

test("selecting stars works with browser history and direct links", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-star="music"]').click();
  await expect(page).toHaveURL(/node=music/);
  await page.locator("[data-detail]").getByRole("button", { name: /Listening/ }).click();
  await expect(page).toHaveURL(/edge=listening/);
  await expect(page.locator("[data-detail]")).toContainText("What can a musical director learn");
  await page.goBack();
  await expect(page.locator("[data-detail] h2")).toHaveText("Music");
  await page.goBack();
  await expect(page.locator("[data-intro]")).toBeVisible();
  await page.goForward();
  await page.reload();
  await expect(page.locator("[data-detail] h2")).toHaveText("Music");
});

test("a chosen subject carries into another lens", async ({ page }) => {
  await page.goto("/?node=music");
  await chooseLens(page, "professional");
  await expect(page.locator("[data-carried]")).toContainText("Looking at Music");
  await expect(page.locator(".career .is-off").first()).toBeAttached();
  await page.getByRole("button", { name: "Show everything" }).click();
  await expect(page.locator("[data-carried]")).toBeHidden();
});

test("plain scrolling over the map moves the page", async ({ page }) => {
  await page.goto("/");
  await page.mouse.move(900, 400);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
});

test("switching lens inside an article keeps the place", async ({ page }) => {
  await page.goto("/stories/little-cities/");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => document.querySelector(".prose h2:nth-of-type(2)")!.scrollIntoView());
  await page.evaluate(() => scrollBy(0, -130));
  const top = () => page.evaluate(() => document.querySelector(".prose h2:nth-of-type(2)")!.getBoundingClientRect().top);
  const before = await top();
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-set-lens="thinker"]')!.click());
  await page.waitForTimeout(600);
  expect(await lensOf(page)).toBe("thinker");
  expect(Math.abs((await top()) - before)).toBeLessThan(90);
});

test("3D loads only on request, keeps the selection, and exits", async ({ page }) => {
  const heavy: string[] = [];
  page.on("request", (r) => r.url().includes("immersive") && heavy.push(r.url()));
  await page.goto("/?node=technology");
  await page.waitForLoadState("networkidle");
  expect(heavy).toEqual([]);
  await page.getByRole("button", { name: "Step inside" }).click();
  await expect(page.locator("#immersive")).toBeVisible();
  expect(heavy.length).toBe(1);
  await expect(page.locator("[data-caption] h2")).toHaveText("Technology");
  await page.locator(".tag", { hasText: "Security" }).dispatchEvent("click");
  await page.keyboard.press("Escape");
  await expect(page.locator("#immersive")).toBeHidden();
  await expect(page.locator("[data-detail] h2")).toHaveText("Security");
});

test("without WebGL the map stays and says so", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith("webgl") ? null : (original as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto("/");
  await page.locator("[data-immerse]").click();
  await expect(page.locator("[data-immerse]")).toContainText("3D isn’t available here");
  await page.locator('[data-star="music"]').click();
  await expect(page.locator("[data-detail] h2")).toHaveText("Music");
});

test("blocked cookies and storage do not break anything", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(document, "cookie", { get: () => "", set: () => undefined });
    Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("blocked", "SecurityError"); } });
  });
  await page.goto("/");
  await chooseLens(page, "performer");
  expect(page.url()).toContain("lens=performer");
  await page.locator('[data-move="music"]').click();
  await expect(page.locator(".trail")).toContainText("Music");
  await page.goto("/preferences/");
  await page.getByRole("button", { name: "Reduced" }).click();
  await expect(page.locator("[data-said]")).toContainText("blocking storage");
  expect(errors).toEqual([]);
});

test("corrupted storage is discarded", async ({ page }) => {
  await page.goto("/about/");
  for (const junk of ["{oops", '"text"', '{"discovered":5,"run":{"challengeId":"trombone-to-security","path":["trombone","security"]}}']) {
    await page.evaluate((v) => localStorage.setItem("ha:v1", v), junk);
    await page.goto("/?lens=performer");
    await expect(page.locator(".trail")).toHaveText("Trombone");
  }
  await expect(page.locator(".notice")).toContainText("map has changed");
});

test("reset and forget do what they say", async ({ page }) => {
  await page.goto("/ideas/harmonics/");
  await chooseLens(page, "musician");
  await page.goto("/preferences/");
  await expect(page.locator("[data-progress]")).toContainText("visited 1 of");
  await page.getByRole("button", { name: "Reset progress" }).click();
  await expect(page.locator("[data-progress]")).toContainText("visited 0 of");
  expect(await savedLens(page)).toBe("musician");
  await page.getByRole("button", { name: "Forget everything" }).click();
  expect(await savedLens(page)).toBeUndefined();
  expect(await lensOf(page)).toBe("explorer");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("search finds things by keyboard", async ({ page }) => {
  await page.goto("/about/");
  await page.keyboard.press("/");
  await page.keyboard.type("doom");
  await expect(page.locator("#search-results a")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/little-cities/);
});

test("the whole game can be played by keyboard, with undo and recovery", async ({ page }) => {
  await page.goto("/?lens=performer");
  const go = async (id: string) => {
    for (let i = 0; i < 60; i += 1) {
      if ((await page.evaluate(() => (document.activeElement as HTMLElement).dataset.move)) === id) return page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
    }
    throw new Error(`Could not reach ${id}`);
  };
  for (const id of ["music", "harmonics", "mathematics", "curiosity"]) await go(id);
  await expect(page.locator("[data-focus]")).toContainText("Out of moves at Curiosity");
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
    await page.keyboard.press("Enter");
    if (i < 2) for (let n = 0; n < 30 && !(await page.getByRole("button", { name: "Undo" }).evaluate((b) => b === document.activeElement)); n += 1) {
      await page.keyboard.press("Tab");
      if (await page.getByRole("button", { name: "Undo" }).evaluate((b) => b === document.activeElement)) { await page.keyboard.press("Shift+Tab"); break; }
    }
  }
  await expect(page.locator(".trail li")).toHaveCount(2);
  for (const id of ["leadership", "technology", "security"]) await go(id);
  await expect(page.locator("[data-focus]")).toContainText("You made it to Security");
  await expect(page.locator(".route li")).toHaveCount(4);
  await page.reload();
  await expect(page.locator("[data-focus]")).toContainText("You made it to Security");
});

test("stars can be reached and chosen with arrow keys", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-star="music"]').focus();
  await page.keyboard.press("ArrowRight");
  const reached = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.star);
  expect(reached).not.toBe("music");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`node=${reached}`));
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-intro]")).toBeVisible();
});

test("only first-party requests are made, and sound stays off", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => !r.url().startsWith("http://localhost") && !r.url().startsWith("data:") && outside.push(r.url()));
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor() { super(); (window as unknown as { heard: boolean }).heard = true; } };
  });
  for (const path of ["/", "/?lens=musician", "/about/", "/stories/little-cities/"]) await page.goto(path, { waitUntil: "networkidle" });
  await page.goto("/?lens=musician");
  await page.locator('[data-position="5"]').click();
  await page.locator('[data-partial="7"]').click();
  await expect(page.locator("[data-note]")).toContainText("31 cents flat");
  expect(await page.evaluate(() => (window as unknown as { heard?: boolean }).heard)).toBeUndefined();
  expect(outside).toEqual([]);
});

test("recordings play in the page, one at a time, and load nothing before that", async ({ page }) => {
  const asked: string[] = [];
  await page.route("https://w.soundcloud.com/**", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("url")!);
    return route.fulfill({ contentType: "text/html", body: "<p>Player</p>" });
  });
  await page.goto("/?lens=musician");
  await expect(page.locator(".recordings li")).toHaveCount(4);
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Play Because" }).click();
  await expect(page.locator("iframe")).toBeInViewport();
  await page.getByRole("button", { name: "Play Count Bubba" }).click();
  await expect(page.locator("iframe")).toHaveCount(1);
  expect(asked.map((u) => u.split("/").pop())).toEqual(["because-beatles-mp3", "count-bubba-bone-soli"]);
  await page.getByRole("button", { name: "Stop Count Bubba" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.goto("/recordings/lay-down/");
  await page.getByRole("button", { name: "Play Lay Down" }).click();
  await expect(page.locator("iframe")).toBeVisible();
});

test("the editor holds nothing until it is set up and signed in to, and no page links to it", async ({ page }) => {
  await page.goto("/edit/");
  await expect(page.locator("#editor")).toHaveText("The editor isn’t set up on this copy of the site.");
  await page.goto("/contents/");
  await expect(page.locator('a[href*="/edit"]')).toHaveCount(0);
});

test("unknown addresses get a real 404", async ({ page }) => {
  const response = await page.goto("/nowhere/");
  expect(response!.status()).toBe(404);
  await expect(page.locator("h1")).toContainText("nothing at this address");
});

test("the cluster model follows the majority rule", async ({ page }) => {
  await page.goto("/lab/homelab/");
  await page.locator('[data-member="A"]').click();
  await expect(page.locator("[data-state]")).toContainText("Still a majority");
  await page.locator('[data-member="B"]').click();
  await expect(page.locator("[data-state]")).toContainText("No majority");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("articles, the index and the map's links all work", async ({ page }) => {
    await page.goto("/stories/little-cities/");
    await expect(page.locator(".prose")).toContainText("It ran painfully slowly");
    await expect(page).toHaveTitle(/Little Cities/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://henryarroyo.com/stories/little-cities/");
    await page.goto("/");
    await page.locator('[data-star="music"]').click();
    await expect(page).toHaveURL(/subjects\/music/);
  });
});
