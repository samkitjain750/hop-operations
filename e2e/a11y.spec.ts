import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const routes = ["/dashboard", "/tasks", "/projects", "/chat", "/inbox", "/files", "/attendance", "/employees", "/reports", "/settings"];

for (const route of routes) {
  test(`axe: ${route} has no serious or critical violations`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(
      blocking.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });
}

test("dialog traps focus and returns it on close", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Keyboard focus order is checked on desktop");
  await page.goto("/tasks");
  const trigger = page.getByRole("button", { name: /create task/i }).first();
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    // Focus may rest on the dialog's own sentinel span, but never on the page behind it.
    const behind = await page.evaluate(() => Boolean(document.activeElement?.closest("aside, nav, header, main")));
    expect(behind).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("command palette is fully keyboard operable", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Keyboard shortcut is a desktop affordance");
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("combobox").or(page.getByRole("textbox")).first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[cmdk-item][data-selected="true"], [role="option"][aria-selected="true"]').first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("interactive controls show a visible focus ring", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Keyboard focus is a desktop concern");
  await page.goto("/tasks");
  await expect(page.getByRole("button", { name: /create task/i }).first()).toBeVisible();
  const missing: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const visible = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
      const ring = s.boxShadow !== "none";
      const border = el.matches("input, textarea, select");
      return { label: (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 30), ok: visible || ring || border };
    });
    if (info && !info.ok) missing.push(info.label);
  }
  expect(missing).toEqual([]);
});
