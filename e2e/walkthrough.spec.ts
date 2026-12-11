import { expect, test, type Page } from "@playwright/test";

/** SOW section 7: the final acceptance walkthrough, from a freshly seeded database in sample mode. */
test.describe.configure({ mode: "serial" });

async function runSample(page: Page, slug: string) {
  await page.goto(`/clients/${slug}/runs`);
  await page.getByRole("button", { name: "Run approved prompts (sample)" }).click();
  await page.waitForURL(/\/runs\/run_/);
}

async function draftApproveFromGap(page: Page, slug: string, questionText: RegExp) {
  await page.goto(`/clients/${slug}/gaps`);
  const gap = page.getByTestId("gap").filter({ hasText: questionText }).first();
  await gap.getByRole("button", { name: "Draft brief" }).click();
  await page.waitForURL(/\/briefs\/brf_/);
  await expect(page.getByText("Draft created")).toBeVisible();
  await page.getByRole("button", { name: /Approve as/ }).click();
  await expect(page.getByText("Approved. Review the route")).toBeVisible();
  return page.url().split("?")[0];
}

test("portfolio opens both fictional client projects", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Tallybird Payroll" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Orchardline Pay" })).toBeVisible();
});

let tallyBrief = "";
let orchardBrief = "";

test("run approved questions: a failed check is visible, retried, and the run completes", async ({ page }) => {
  await runSample(page, "tallybird");
  await expect(page.getByText("Run finished: partial.")).toBeVisible();
  await expect(page.locator('[data-testid="check-row"][data-status="failed"]')).toHaveCount(1);
  await page.getByRole("button", { name: /Retry 1 failed check/ }).click();
  await expect(page.getByText(/Run is now completed/)).toBeVisible();
  await expect(page.locator('[data-testid="check-row"][data-status="failed"]')).toHaveCount(0);
});

test("a competitor gap opens the underlying answer", async ({ page }) => {
  await page.goto("/clients/tallybird/gaps");
  const top = page.getByTestId("gap").first();
  await expect(top.getByTestId("factors")).toContainText("Service priority");
  await top.getByTestId("evidence-link").first().click();
  await expect(page.getByTestId("answer")).toBeVisible();
});

test("agency route: Tallybird's gap goes to the agency writer", async ({ page }) => {
  tallyBrief = await draftApproveFromGap(page, "tallybird", /Germany/);
  await expect(page.getByTestId("route-preview")).toContainText("Leo Brandt (agency writer)");
  await page.getByRole("button", { name: "Confirm handoff" }).click();
  await expect(page.getByTestId("owner")).toHaveText("Leo Brandt (Agency writer)");
});

test("in-house route: the same kind of gap goes to Orchardline's brand editor", async ({ page }) => {
  await runSample(page, "orchardline");
  orchardBrief = await draftApproveFromGap(page, "orchardline", /12 US states/);
  await expect(page.getByTestId("route-preview")).toContainText("Priya Nair");
  await page.getByRole("button", { name: "Confirm handoff" }).click();
  await expect(page.getByTestId("owner")).toHaveText("Priya Nair (In-house editor)");
  await expect(page.getByText("Waiting on client").first()).toBeVisible();
});

test("change the execution owner and confirm the reassignment without duplicating work", async ({ page }) => {
  await page.goto("/clients/orchardline/briefs");
  const rowsBefore = await page.locator("tbody tr").count();
  await page.goto("/clients/orchardline/playbook");
  await page.getByLabel("Who executes approved briefs").selectOption("agency");
  await page.getByLabel("Execution owner name").fill("Leo Brandt");
  await page.getByRole("button", { name: "Save playbook" }).click();
  await expect(page.getByText(/Playbook saved/)).toBeVisible();
  await page.goto(orchardBrief);
  await expect(page.getByTestId("route-preview")).toContainText("Leo Brandt");
  await page.getByRole("button", { name: "Confirm reassignment" }).click();
  await expect(page.getByTestId("owner")).toHaveText("Leo Brandt (Agency writer)");
  await page.goto("/clients/orchardline/briefs");
  await expect(page.locator("tbody tr")).toHaveCount(rowsBefore);
});

test("record shipment, run the seeded follow-up, and compare", async ({ page }) => {
  await page.goto(tallyBrief);
  await page.getByRole("textbox", { name: "Shipped URL" }).fill("https://tallybird.example/employer-of-record/germany");
  await page.getByRole("button", { name: "Mark shipped" }).click();
  await expect(page.getByText(/Shipment recorded/)).toBeVisible();
  await page.goto("/");
  await expect(page.locator("#followups ~ .table-wrap")).toContainText("Tallybird Payroll");
  await page.goto(tallyBrief);
  await page.getByRole("button", { name: "Run follow-up (sample)" }).click();
  await expect(page.getByTestId("comparison")).toContainText("does not establish");
  await expect(page.getByTestId("comparison")).toContainText("Follow-up");
});

test("export a recap for the selected client only", async ({ page, request }) => {
  await page.goto("/clients/tallybird/recap");
  await expect(page.getByTestId("recap")).toContainText("Executed by: Leo Brandt");
  const md = await (await request.get("/api/clients/tallybird/recap")).text();
  expect(md).toContain("Tallybird Payroll");
  expect(md).not.toContain("Orchardline");
  expect(md).toMatch(/\*\*Successful samples:\*\* \d+/);
  expect(md).toMatch(/\*\*Collection method:\*\* Seeded sample/);
});
