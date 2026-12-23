import { expect, test as setup } from "@playwright/test";

const EMAIL = process.env.E2E_EMAIL ?? "admin@hop.local";
const PASSWORD = process.env.E2E_PASSWORD ?? "";

setup("sign in once and keep the session", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#login-email").fill(EMAIL);
  await page.locator("#login-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.context().storageState({ path: "e2e/.auth/user.json" });
});
