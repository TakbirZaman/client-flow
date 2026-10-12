// tests/e2e/smoke.spec.ts
import { expect, test } from "@playwright/test";

test("signup -> client -> invoice draft", async ({ page }) => {
  const email = `e2e-${Date.now()}@test.dev`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("E2E Owner");
  await page.getByLabel("Workspace name").fill("E2E Studio");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Passw0rd!e2e-test");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/dashboard/);

  await page.goto("/clients");
  await page.getByLabel("Name").fill("Globex");
  await page.getByLabel("Billing email").fill("ap@globex.test");
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page.getByText("Globex", { exact: true })).toBeVisible();

  await page.goto("/invoices/new");
  await page.getByLabel("Description").fill("Retainer");
  await page.getByLabel("Unit price").fill("1500");
  await page.getByRole("button", { name: "Create invoice" }).click();
  await expect(page).toHaveURL(/invoices\/(?!new(?:$|[?#]))[^/?#]+$/, {
    timeout: 30000,
  });
  await expect(page.getByText("INV-0001")).toBeVisible();

  await page.goto("/analytics");
  await expect(
    page.getByRole("heading", { name: "Profitability & capacity" }),
  ).toBeVisible();
  await page.goto("/settings/integrations");
  await expect(
    page.getByRole("heading", { name: "Google Calendar" }),
  ).toBeVisible();
  await page.goto("/settings/webhooks");
  await expect(
    page.getByRole("heading", { name: "Webhooks & delivery" }),
  ).toBeVisible();
  await page.goto("/templates");
  await page.getByLabel("Template title").fill("Reusable retainer");
  await page.getByLabel("Section text").fill("Monthly engineering work");
  await page.getByRole("button", { name: "Save template" }).click();
  await expect(
    page.getByRole("heading", { name: "Reusable retainer" }),
  ).toBeVisible();
  await page.goto("/settings/compliance");
  await expect(
    page.getByRole("heading", { name: "Security evidence" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
