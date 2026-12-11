import { expect, test, type Browser } from "@playwright/test";

/** Sign-in, roles, user management and model settings. */
test.describe.configure({ mode: "serial" });

const signedOut = (browser: Browser) => browser.newContext({ storageState: { cookies: [], origins: [] } });

test("signed-out visitors are sent to sign in, and exports refuse them", async ({ browser }) => {
  const ctx = await signedOut(browser);
  const page = await ctx.newPage();
  await page.goto("/clients/tallybird/runs");
  await expect(page).toHaveURL(/\/login\?next=%2Fclients%2Ftallybird%2Fruns/);
  const res = await page.request.get("/api/clients/tallybird/recap");
  expect(res.status()).toBe(401);
  await page.getByLabel("Email").fill("test@efficialabs.com");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That email and password do not match an account.")).toBeVisible();
  await ctx.close();
});

test("an admin manages models: add, untick, disable and remove", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "AI provider and models" })).toBeVisible();
  await expect(page.getByTestId("model-row")).toHaveCount(1);
  await page.getByLabel("OpenRouter model id").fill("anthropic/claude-e2e");
  await page.getByLabel("Label (optional)").fill("Claude E2E");
  await page.getByRole("button", { name: "Add model" }).click();
  await expect(page.getByText("Claude E2E (anthropic/claude-e2e) added.")).toBeVisible();
  const row = page.getByTestId("model-row").filter({ hasText: "anthropic/claude-e2e" });
  await row.getByRole("button", { name: "Disable" }).click();
  await expect(row.getByText("Disabled")).toBeVisible();
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText(/anthropic\/claude-e2e removed/)).toBeVisible();
  await expect(page.getByTestId("model-row")).toHaveCount(1);
});

test("an admin adds a viewer, who must set a password and cannot change anything", async ({ page, browser }) => {
  await page.goto("/settings/users");
  await page.getByLabel("Name").fill("Vera Viewer");
  await page.getByLabel("Email").fill("vera@example.com");
  await page.getByLabel("Role").selectOption("viewer");
  await page.getByLabel("Temporary password", { exact: true }).fill("temporary-pass-1");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText(/Vera Viewer can now sign in/)).toBeVisible();

  const ctx = await signedOut(browser);
  const v = await ctx.newPage();
  await v.goto("/login");
  await v.getByLabel("Email").fill("vera@example.com");
  await v.getByLabel("Password").fill("temporary-pass-1");
  await v.getByRole("button", { name: "Sign in" }).click();
  await expect(v).toHaveURL(/\/settings\/account\?first=1/);
  await v.goto("/clients/tallybird");
  await expect(v).toHaveURL(/\/settings\/account/);
  await v.getByLabel("Temporary password", { exact: true }).fill("temporary-pass-1");
  await v.getByLabel("New password", { exact: true }).fill("vera-own-password");
  await v.getByLabel("Confirm new password", { exact: true }).fill("vera-own-password");
  await v.getByRole("button", { name: "Set password and continue" }).click();
  await expect(v.getByText("Password set.")).toBeVisible();
  await expect(v.getByText("View only")).toBeVisible();

  // Viewers can read but every change is refused.
  await v.goto("/clients/tallybird/runs");
  await v.getByRole("button", { name: "Run approved prompts (sample)" }).click();
  await expect(v.getByText(/You have view-only access/)).toBeVisible();
  await v.goto("/settings/users");
  await expect(v.getByText("That page needs the Admin role.")).toBeVisible();

  // Disabling the account ends the viewer's session at once.
  await page.goto("/settings/users");
  const row = page.getByTestId("user-row").filter({ hasText: "vera@example.com" });
  await row.getByText("Manage").click();
  await row.getByRole("button", { name: "Disable and sign out" }).click();
  await expect(page.getByText(/Vera Viewer is disabled/)).toBeVisible();
  await v.goto("/");
  await expect(v).toHaveURL(/\/login/);
  await ctx.close();
});

test("the admin cannot lock themselves out from the users page", async ({ page }) => {
  await page.goto("/settings/users");
  const me = page.getByTestId("user-row").filter({ hasText: "test@efficialabs.com" });
  await expect(me.getByText("(you)")).toBeVisible();
  await expect(me.getByRole("combobox")).toHaveCount(0);
});
