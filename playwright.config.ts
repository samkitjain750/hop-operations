import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3022";

/**
 * Smoke tests run against a live dev stack (`npm run dev`) with the seeded admin.
 * Set E2E_EMAIL / E2E_PASSWORD to use another account. Uses installed Google Chrome,
 * so no browser download is needed.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL,
    channel: "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      dependencies: ["setup"],
      testMatch: /(smoke|a11y)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 }, storageState: "e2e/.auth/user.json" },
    },
    {
      name: "mobile",
      dependencies: ["setup"],
      testMatch: /(smoke|a11y)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 390, height: 844 }, hasTouch: true, storageState: "e2e/.auth/user.json" },
    },
  ],
});
