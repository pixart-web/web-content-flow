import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets a developer run the suite when 3000 is taken by another
// project. CI leaves it unset and keeps 3000.
const port = Number(process.env.E2E_PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65_535)
  throw new Error(
    `E2E_PORT must be a port number, got "${process.env.E2E_PORT}".`,
  );
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  ...(process.env.CI ? { workers: 1 } : {}),
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: origin,
    trace: "on-first-retry",
    permissions: ["clipboard-read", "clipboard-write"],
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile-chromium",
      use: { ...devices["Galaxy S9+"] },
    },
  ],
  webServer: {
    command: `pnpm dev --port ${port}`,
    url: origin,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      E2E_DEV_SERVER: "true",
      NEXT_PUBLIC_APP_URL: origin,
      AUTH_URL: origin,
      AUTH_SECRET: "playwright-secret-with-at-least-32-characters",
      DATABASE_URL:
        process.env.DATABASE_URL ??
        "postgresql://web_content_flow:web_content_flow@127.0.0.1:5432/web_content_flow_test",
    },
  },
});
