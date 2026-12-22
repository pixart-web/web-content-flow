import { expect, type Page, test } from "@playwright/test";

// Fases 30 and 31 (docs 61 and 63): the visual website editor.

const PROJECT = "/app/projects/phase1-urbanstride-project";
const EDITOR = `${PROJECT}/studios/website-editor`;

async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("demo@webcontentflow.local");
  await page.getByLabel("Password").fill("UrbanStride-demo-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
}

async function openEditor(page: Page) {
  await page.goto(EDITOR);
  const start = page.getByRole("button", { name: "Start the site" });
  if (await start.isVisible()) await start.click();
  await expect(page.getByRole("heading", { name: "Sections" })).toBeVisible({
    timeout: 20_000,
  });
}

const sectionButtons = (page: Page) =>
  page
    .getByRole("region", { name: "Sections" })
    .getByRole("listitem")
    .locator("button[aria-pressed]");

const order = async (page: Page) =>
  (await sectionButtons(page).allTextContents()).map((t) => t.split(":")[0]);

test("edits a page, saves it and reopens it at 360, 768 and 1440 px", async ({
  page,
}) => {
  test.skip(test.info().project.name !== "chromium");
  await signIn(page);
  await openEditor(page);

  const banner = sectionButtons(page)
    .filter({ hasText: /^Banner/ })
    .first();
  await banner.click();
  const heading = `Fresh bread ${Date.now()}`;
  await page.getByLabel("Heading", { exact: true }).fill(heading);

  // Move the banner with the keyboard, undo it, redo it.
  const before = await order(page);
  const index = before.indexOf("Banner");
  const by = index < before.length - 1 ? "ArrowDown" : "ArrowUp";
  await sectionButtons(page).filter({ hasText: heading }).focus();
  await page.keyboard.press(`Alt+${by}`);
  await expect(page.getByRole("status").first()).toHaveText(/Moved/);
  const moved = await order(page);
  expect(moved).not.toEqual(before);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await order(page)).toEqual(before);
  await page.getByRole("button", { name: "Redo" }).click();
  expect(await order(page)).toEqual(moved);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved as revision \d+\./)).toBeVisible();

  await page.reload();
  await expect(sectionButtons(page).first()).toBeVisible();
  expect(await order(page)).toEqual(moved);
  await sectionButtons(page).filter({ hasText: heading }).click();
  await expect(page.getByLabel("Heading", { exact: true })).toHaveValue(
    heading,
  );

  for (const width of [360, 768, 1440]) {
    await page.getByRole("radio", { name: `${width} px` }).click();
    const frame = page.locator(`iframe[data-width="${width}"]`);
    await expect(
      frame.contentFrame().getByRole("heading", { name: heading }),
    ).toBeVisible();
    const fits = await (await frame.elementHandle())!.contentFrame().then((f) =>
      f!.evaluate(() => ({
        width: window.innerWidth,
        overflow:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      })),
    );
    expect(fits).toEqual({ width, overflow: false });
  }
});

test("turns entrances off for reduced motion and reaches every link by keyboard", async ({
  page,
}) => {
  test.skip(test.info().project.name !== "chromium");
  await signIn(page);
  await openEditor(page);
  await page.goto(`${EDITOR}/preview`);
  const animations = () =>
    page
      .locator("[data-motion]")
      .evaluateAll((nodes) =>
        nodes.map((n) => getComputedStyle(n).animationName),
      );

  await page.emulateMedia({ reducedMotion: "no-preference" });
  const moving = await animations();
  expect(moving.length).toBeGreaterThan(0);
  expect(moving.every((name) => name.startsWith("wcf-"))).toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await animations()).every((name) => name === "none")).toBe(true);

  // Tab starts at the skip link, which shows a focus ring and jumps to main.
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  expect(await skip.evaluate((n) => getComputedStyle(n).outlineStyle)).not.toBe(
    "none",
  );

  // Every link on the page is reached by Tab, in order, with a focus ring.
  const links = await page.locator("a[href]").count();
  const reached: string[] = [];
  for (let i = 0; i < links; i++) {
    if (i > 0) await page.keyboard.press("Tab");
    reached.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return `${el.tagName}|${getComputedStyle(el).outlineStyle}|${el.textContent}`;
      }),
    );
  }
  expect(reached).toHaveLength(links);
  for (const entry of reached) {
    const [tag, outline] = entry.split("|");
    expect(tag).toBe("A");
    expect(outline).not.toBe("none");
  }

  await page.keyboard.press("Shift+Tab");
  for (let i = 1; i < links - 1; i++) await page.keyboard.press("Shift+Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});
