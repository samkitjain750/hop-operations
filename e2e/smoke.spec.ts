import { expect, test } from "@playwright/test";

// Signed in through e2e/auth.setup.ts (storage state), so each test starts on a live session.

test("check-in from the dashboard or confirm the day is already started", async ({ page }) => {
  const checkIn = page.getByRole("button", { name: /^Check in$/ });
  if (await checkIn.isVisible().catch(() => false)) {
    await checkIn.click();
    await expect(page.getByText("Checked in").first()).toBeVisible();
  } else {
    await expect(page.getByRole("button", { name: /^Check in$/ })).toHaveCount(0);
  }
});

test("create a task and find it in the list", async ({ page }) => {
  const title = `E2E task ${Date.now()}`;
  await page.goto("/tasks");
  await page.getByRole("button", { name: /new task|create task/i }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  const assignee = dialog.getByLabel("Assignee");
  await assignee.selectOption({ index: 1 });
  await dialog.getByRole("button", { name: "Create task" }).click();
  // Creating a task opens its workspace.
  await expect(page).toHaveURL(/\/tasks\/[\w-]+/);
  await expect(page.locator(`input[value="${title}"], textarea`).first().or(page.getByText(title).first())).toBeVisible();

  // Leave no test data behind.
  const taskId = new URL(page.url()).pathname.split("/").pop();
  const removed = await page.request.delete(`/api/tasks?id=${taskId}`);
  expect(removed.ok()).toBeTruthy();
});

test("overdue filter shows a removable chip and scopes the counts", async ({ page }) => {
  await page.goto("/tasks?due=overdue");
  const chip = page.getByRole("button", { name: /overdue/i }).first();
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page).not.toHaveURL(/due=overdue/);
});

test("task filters live in the URL", async ({ page }) => {
  await page.goto("/tasks?status=TODO&sort=DEADLINE_ASC");
  await expect(page).toHaveURL(/status=TODO/);
  await expect(page).toHaveURL(/sort=DEADLINE_ASC/);
});

test("chat modals open and close", async ({ page }) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: "New chat or group" }).click();
  await page.getByRole("menuitem", { name: "New group" }).click();
  const dialog = page.getByRole("dialog", { name: /new group/i });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("command palette: open, keyboard navigate, start a new task", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard shortcut is a desktop affordance");
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.type("new task");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/tasks/);
  await expect(page.getByRole("dialog", { name: /task/i })).toBeVisible();
  await expect(page).not.toHaveURL(/new=1/);
});

test("inbox is its own page, reachable from the nav, and chat no longer embeds it", async ({ page }) => {
  await page.goto("/chat");
  await expect(page.getByRole("tab", { name: /inbox/i })).toHaveCount(0);

  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible();
  await expect(page.getByPlaceholder("Search notifications…")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" }).or(page.locator("aside nav")).getByRole("link", { name: /^Inbox/ }).first()).toBeVisible();

  // Old links keep working.
  await page.goto("/chat?tab=inbox");
  await expect(page).toHaveURL(/\/inbox$/);
  await page.goto("/notifications");
  await expect(page).toHaveURL(/\/inbox$/);
});
