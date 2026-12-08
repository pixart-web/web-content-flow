import { expect, test } from "@playwright/test";

// CI has no WordPress site, so this covers what works without one: the
// settings page, the transport check before any request leaves, and the item
// section pointing to settings while nothing is connected.
test("WordPress settings refuse plain http and the item links to settings", async ({
  page,
}) => {
  test.skip(test.info().project.name !== "chromium");
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("demo@webcontentflow.local");
  await page.getByLabel("Password").fill("UrbanStride-demo-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);

  await page.goto("/app/settings");
  await page.getByRole("link", { name: /WordPress/ }).click();
  await expect(page).toHaveURL(/\/app\/settings\/wordpress$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "WordPress" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Connect a site" }),
  ).toBeVisible();

  await page.getByLabel("Site address").fill("http://blog.example.com");
  await page.getByLabel("WordPress username").fill("editor");
  await page
    .getByLabel("Application Password")
    .fill("abcd efgh ijkl mnop qrst uvwx");
  await page.getByRole("button", { name: "Connect and test" }).click();
  await expect(page.getByText(/Use an https address/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Connect a site" }),
  ).toBeVisible();

  await page.goto("/app/projects/phase1-urbanstride-project/content/ads");
  await page.getByRole("link", { name: /UrbanStride LinkedIn ad/ }).click();
  const panel = page.getByRole("region", { name: "WordPress" });
  await expect(panel).toBeVisible();
  await expect(
    panel.getByRole("link", { name: "Connect a WordPress site" }),
  ).toHaveAttribute("href", "/app/settings/wordpress");
});
