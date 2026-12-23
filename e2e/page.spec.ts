import { expect, test, type Page } from "@playwright/test";
import golden from "../test/golden.json" with { type: "json" };

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

async function skipToEnd(page: Page): Promise<void> {
  await expect(page.locator("#playback")).toBeVisible({ timeout: 40_000 });
  await page.locator("#scrub").focus();
  await page.keyboard.press("End");
}

test("every golden race comes out the same in this browser", async ({ page }) => {
  for (const { a, b, fingerprint } of golden) {
    await page.goto(`/#${encodeURIComponent(a)}-vs-${encodeURIComponent(b)}`);
    await skipToEnd(page);
    await expect(page.locator("#facts")).toContainText(fingerprint);
  }
});

test("typing a name grows its machine and names the address", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#facts")).toContainText("one crank", { timeout: 30_000 });
  await page.fill("#name-a", "Maria");
  await expect(page).toHaveURL(/#maria$/);
  await expect(page.locator("#facts")).toContainText("practice walks", { timeout: 30_000 });
  await expect(page).toHaveTitle("Maria | Gaitling");
  await expect(page.locator("#name-b")).toHaveValue("");
});

test("two names race from the form, play, pause and finish", async ({ page }) => {
  await page.goto("/");
  await page.fill("#name-a", "José");
  await page.fill("#name-b", "maria");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#jose-vs-maria$/);
  await expect(page.locator("#playback")).toBeVisible({ timeout: 40_000 });
  await expect(page.locator("#name-a")).toHaveValue("José");
  await expect(page.locator("#clock")).not.toHaveText("0.0 s");
  await page.locator("#play").click();
  const stopped = await page.locator("#clock").textContent();
  await page.waitForTimeout(300);
  await expect(page.locator("#clock")).toHaveText(stopped!);
  await skipToEnd(page);
  await expect(page.locator("#verdict")).toHaveClass(/final/);
  await expect(page.locator("#verdict")).toContainText(/José|Jose|Maria/);
});

test("back returns from a race to the machine", async ({ page }) => {
  await page.goto("/#ada");
  await expect(page.locator("#facts")).toContainText("practice walks", { timeout: 30_000 });
  await page.fill("#name-b", "grace");
  await page.click("#go");
  await expect(page.locator("#playback")).toBeVisible({ timeout: 40_000 });
  await page.goBack();
  await expect(page).toHaveURL(/#ada$/);
  await expect(page.locator("#playback")).toBeHidden();
  await expect(page.locator("#facts")).toContainText("practice walks", { timeout: 30_000 });
});

test("an unusable name is explained", async ({ page }) => {
  await page.goto("/");
  await page.fill("#name-a", "🦀");
  await page.click("#go");
  await expect(page.locator("#caption")).toContainText("letter or number");
});

test("nothing spills sideways and the canvas is painted", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/#stamatis-vs-maria");
  await expect(page.locator("#playback")).toBeVisible({ timeout: 40_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const colours = await page.evaluate(() => {
    const c = document.querySelector("canvas")!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 404) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
    return seen.size;
  });
  expect(colours).toBeGreaterThan(8);
});

test("reduced motion waits for the play button", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#ada-vs-grace");
  await expect(page.locator("#playback")).toBeVisible({ timeout: 40_000 });
  await expect(page.locator("#clock")).toHaveText("0.0 s");
  await expect(page.locator("#play")).toHaveAttribute("aria-label", "Play");
});
