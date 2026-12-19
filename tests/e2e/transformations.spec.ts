import { expect, test } from "@playwright/test";

test("queues a translation as a new version and blocks a second run", async ({
  page,
}) => {
  test.skip(test.info().project.name !== "chromium");
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("demo@webcontentflow.local");
  await page.getByLabel("Password").fill("UrbanStride-demo-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);

  await page.goto("/app/projects/phase1-urbanstride-project/content/ads");
  await page.getByRole("link", { name: /UrbanStride LinkedIn ad/ }).click();
  const panel = page.getByRole("region", { name: "Transform" });
  await expect(panel).toBeVisible();

  await panel
    .getByLabel("Transformation", { exact: true })
    .selectOption("TRANSLATE");
  await expect(panel.getByLabel("Language", { exact: true })).toHaveValue(
    "pt-PT",
  );
  await expect(
    panel.getByText("Translate every text field into another language."),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Transform" }).click();

  await expect(
    panel.getByText(
      "Translated into Portuguese (Portugal): queued. A new version appears when it finishes.",
    ),
  ).toBeVisible();
  await page.reload();
  // A fast worker may finish before the reload, so either state is valid.
  // The refusal of a second run is asserted deterministically in
  // tests/integration/content-transformation.integration.test.ts.
  const lastRun = panel.getByText(
    /Last run:.*Translated into Portuguese \(Portugal\).*(in progress|done)/,
  );
  await expect(lastRun).toBeVisible();
  if (/in progress/.test((await lastRun.textContent()) ?? "")) {
    await expect(
      panel.getByRole("button", { name: "Transform" }),
    ).toBeDisabled();
    await expect(
      panel.getByText("A transformation is running on this item."),
    ).toBeVisible();
  }
  await expect(panel.getByText(/Last run:.*· done/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(panel.getByRole("button", { name: "Transform" })).toBeEnabled();
});

test("market adaptation needs a market", async ({ page }) => {
  test.skip(test.info().project.name !== "chromium");
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("demo@webcontentflow.local");
  await page.getByLabel("Password").fill("UrbanStride-demo-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/projects/phase1-urbanstride-project/content/ads");
  await page
    .getByRole("link", { name: /UrbanStride Google Search ad/ })
    .click();
  const panel = page.getByRole("region", { name: "Transform" });
  await panel
    .getByLabel("Transformation", { exact: true })
    .selectOption("ADAPT_MARKET");
  await expect(panel.getByLabel("Market", { exact: true })).toHaveAttribute(
    "required",
    "",
  );
  await expect(panel.getByLabel("Language", { exact: true })).toHaveCount(0);
});
