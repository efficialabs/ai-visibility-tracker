import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "avt-test-"));
process.env.DATABASE_PATH = path.join(dir, "test.db");
delete process.env.OPENROUTER_API_KEY;

const { closeDb, getDb } = await import("@/db");
const { seedDemo } = await import("@/lib/seed");
const repo = await import("@/lib/repo");
const { executeRun, retryFailedChecks, saveCheckResult } = await import("@/lib/runs");
const settings = await import("@/lib/settings");
const wf = await import("@/lib/workflow");
const { recapMarkdown, briefMarkdown } = await import("@/lib/export/markdown");
const { templateSuggestions } = await import("@/lib/generate/prompts");
const { clientMetrics } = await import("@/lib/views");

beforeAll(async () => {
  await seedDemo();
});
afterAll(() => {
  closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});

const tally = () => repo.getClient("tallybird")!;
const orchard = () => repo.getClient("orchardline")!;
const count = (sql: string, ...args: unknown[]) => (getDb().prepare(sql).get(...args) as { n: number }).n;

/** A live run with one answered check, written straight to the database (no provider call). */
function fakeLiveRun(opts: { clientId: string; promptVersionId: string; model: string; answer: string; startedAt: string; kind?: "baseline" | "followup"; briefId?: string }) {
  const runId = `run_fake${Math.random().toString(36).slice(2, 10)}`;
  const checkId = `chk_fake${Math.random().toString(36).slice(2, 10)}`;
  getDb()
    .prepare("INSERT INTO runs (id, client_id, kind, mode, collection_method, model, status, brief_id, started_at) VALUES (?, ?, ?, 'live', 'live', ?, 'completed', ?, ?)")
    .run(runId, opts.clientId, opts.kind ?? "baseline", opts.model, opts.briefId ?? null, opts.startedAt);
  getDb().prepare("INSERT INTO checks (id, run_id, prompt_version_id, status, attempt) VALUES (?, ?, ?, 'pending', 0)").run(checkId, runId, opts.promptVersionId);
  saveCheckResult(checkId, repo.getClient(opts.clientId)!, { ok: true, answer: opts.answer, citations: [], model: opts.model }, 1, opts.startedAt);
  return runId;
}

describe("seeded workspaces (SOW 01)", () => {
  it("loads two clients, each with five approved prompts and a history run", () => {
    expect(repo.listClients()).toHaveLength(2);
    for (const c of repo.listClients()) {
      expect(repo.listPrompts(c.id, "approved")).toHaveLength(5);
      expect(repo.listRuns(c.id)).toHaveLength(1);
    }
  });

  it("editing one client's playbook leaves the other intact", () => {
    const before = orchard();
    const t = tally();
    repo.updateClient(t.id, { ...t, services: t.services.map((s) => (s.name === "Contractor payments" ? { ...s, priority: "primary" } : s)) });
    repo.updateClient(t.id, { ...t });
    const after = orchard();
    expect(after.services).toEqual(before.services);
    expect(after.executionOwnerName).toBe(before.executionOwnerName);
  });
});

describe("answer checks (SOW 03 and 04)", () => {
  let runId = "";
  it("a sample run finishes partial with one visible failed check", async () => {
    const run = await executeRun({ clientId: tally().id, mode: "sample" });
    runId = run.id;
    expect(run.status).toBe("partial");
    const checks = repo.checksForRun(run.id);
    expect(checks.filter((c) => c.status === "failed")).toHaveLength(1);
    expect(checks.find((c) => c.status === "failed")!.error).toMatch(/timeout/i);
  });

  it("metrics for that run use the four successful answers as the denominator", () => {
    const m = clientMetrics(tally(), runId);
    expect(m.clientRate.denominator).toBe(4);
    expect(m.failed).toBe(1);
  });

  it("retry fixes only the failed check and creates no duplicate results", async () => {
    const before = count("SELECT COUNT(*) n FROM checks WHERE run_id = ?", runId);
    const run = await retryFailedChecks(runId);
    expect(run.status).toBe("completed");
    expect(count("SELECT COUNT(*) n FROM checks WHERE run_id = ?", runId)).toBe(before);
    const retried = repo.checksForRun(runId).find((c) => c.attempt === 2)!;
    expect(retried.attemptLog.map((a) => a.status)).toEqual(["failed", "success"]);
  });

  it("saves the raw answer, citations, prompt version, model and collection method", () => {
    const c = repo.checksForRun(runId)[0];
    expect(c.answer).toBeTruthy();
    expect(c.citations.length).toBeGreaterThan(0);
    expect(c.promptVersion).toBe(1);
    expect(c.model).toBe("seeded-fixture");
    expect(c.collectionMethod).toMatch(/Seeded sample/);
  });

  it("a gap opens the correct underlying answer", () => {
    const gap = repo.listGaps(tally().id).find((g) => g.competitor === "Kestrel Pay" && g.promptText.includes("Germany"))!;
    for (const id of gap.checkIds) {
      const c = repo.getCheck(id)!;
      expect(c.promptVersionId).toBe(gap.promptVersionId);
      expect(c.answer).toContain("Kestrel Pay");
      expect(c.answer).not.toContain("Tallybird");
    }
  });
});

describe("prompt versions (SOW 02)", () => {
  it("turns the Ireland objection into an approved prompt", () => {
    const s = templateSuggestions(tally(), "Employer of record", "Prospects are about to start hiring in Ireland and aren't sure we cover it.");
    expect(s[0].text).toContain("hiring employees in Ireland");
    const p = repo.createPrompt({ clientId: tally().id, text: s[0].text, status: "suggested", service: "Employer of record", intent: "constraint" });
    repo.editPromptText(p.id, "Which employer of record should a startup use when hiring its first employees in Ireland?");
    repo.updatePromptMeta(p.id, { status: "approved" });
    const approved = repo.getPrompt(p.id)!;
    expect(approved.status).toBe("approved");
    expect(approved.current.version).toBe(1); // never run, so edited in place
  });

  it("editing a prompt that has run creates v2 and old answers keep v1 wording", () => {
    const p = repo.listPrompts(tally().id, "approved")[0];
    const oldText = p.current.text;
    const { prompt, newVersion } = repo.editPromptText(p.id, `${oldText} Please be specific.`);
    expect(newVersion).toBe(true);
    expect(prompt.current.version).toBe(2);
    const old = repo.checksForPromptVersion(p.versions[0].id);
    expect(old.length).toBeGreaterThan(0);
    expect(old.every((c) => c.promptText === oldText && c.promptVersion === 1)).toBe(true);
  });
});

describe("priorities (SOW 05)", () => {
  it("a recurring primary-service gap outranks the secondary-service gap", () => {
    const gaps = repo.listGaps(tally().id);
    const primary = gaps.find((g) => g.service === "Employer of record" && g.gapChecks >= 2)!;
    const secondary = gaps.find((g) => g.service === "Contractor payments")!;
    expect(primary.priority.score).toBeGreaterThan(secondary.priority.score);
    expect(gaps.indexOf(primary)).toBeLessThan(gaps.indexOf(secondary));
  });
});

describe("manual mention correction", () => {
  it("correcting the ambiguous 'orchard' match opens gaps for Orchardline", async () => {
    await executeRun({ clientId: orchard().id, mode: "sample" });
    const check = repo
      .checksForClient(orchard().id)
      .find((c) => c.promptText.includes("state tax registration") && c.mentions.some((m) => m.ambiguous))!;
    expect(repo.getDbGapsForCheck(check.id)).toHaveLength(0);
    const mention = check.mentions.find((m) => m.isClient)!;
    repo.setManualMention(mention.id, false, "Refers to a farm, not the brand");
    repo.syncGapsForCheck(check.id);
    expect(repo.getDbGapsForCheck(check.id).map((g) => g.competitor).sort()).toEqual(["Halden Workforce", "Kestrel Pay"]);
  });
});

describe("briefs, routing and follow-up (SOW 06 to 10)", () => {
  let tBrief = "";
  let oBrief = "";

  it("drafts stay in review until approved", async () => {
    const gap = repo.listGaps(tally().id)[0];
    const brief = await wf.draftBriefForGap(gap.id, "page_update", "sample");
    tBrief = brief.id;
    expect(brief.status).toBe("draft");
    expect(brief.evidence).toContain(gap.competitor);
    expect(() => wf.confirmHandoff(brief.id, undefined, "Sam Ortiz")).toThrow(/Approve/);
    wf.approveBrief(brief.id, "Maya Rao");
    expect(repo.getBrief(brief.id)!.status).toBe("approved");
  });

  it("the same kind of gap routes to the agency writer for one client and the in-house editor for the other", async () => {
    wf.confirmHandoff(tBrief, undefined, "Sam Ortiz");
    const t = repo.getBrief(tBrief)!;
    expect([t.ownerName, t.ownerType]).toEqual(["Leo Brandt", "agency"]);

    const gap = repo.listGaps(orchard().id).find((g) => g.service === "Multi-state payroll")!;
    oBrief = (await wf.draftBriefForGap(gap.id, "page_update", "sample")).id;
    wf.approveBrief(oBrief, "Maya Rao");
    wf.confirmHandoff(oBrief, undefined, "Sam Ortiz");
    const o = repo.getBrief(oBrief)!;
    expect([o.ownerName, o.ownerType, o.waitingOnClient]).toEqual(["Priya Nair", "in_house", true]);
    expect(o.followupOwner).toBe("Maya Rao");
    expect(briefMarkdown(oBrief)).toContain("Priya Nair (In-house editor)");
  });

  it("changing the owner and confirming reassignment updates the same work item", () => {
    const before = count("SELECT COUNT(*) n FROM briefs");
    const c = orchard();
    repo.updateClient(c.id, { ...c, executionOwnerType: "agency", executionOwnerName: "Leo Brandt" });
    const route = wf.previewRoute(oBrief);
    expect(route.ownerName).toBe("Leo Brandt");
    wf.confirmHandoff(oBrief, { ownerType: route.ownerType, ownerName: route.ownerName }, "Sam Ortiz");
    expect(count("SELECT COUNT(*) n FROM briefs")).toBe(before);
    expect(repo.getBrief(oBrief)!.ownerName).toBe("Leo Brandt");
    expect(repo.listBriefNotes(oBrief)[0].body).toMatch(/Reassigned from Priya Nair/);
  });

  it("records status updates and shipment, then puts the follow-up in the due queue", () => {
    wf.addStatusUpdate(tBrief, { author: "Sam Ortiz", body: "Waiting on client legal review", waitingOnClient: true, nextAction: "Client legal to approve copy" });
    expect(repo.getBrief(tBrief)!.waitingOnClient).toBe(true);
    wf.recordShipment(tBrief, { url: "https://tallybird.example/employer-of-record/germany", shippedAt: "2026-12-11", author: "Sam Ortiz" });
    const b = repo.getBrief(tBrief)!;
    expect(b.status).toBe("shipped");
    expect(b.followupDue).toBe("2026-12-25T00:00:00.000Z");
  });

  it("a follow-up rerun links to the shipped work and the original baseline", async () => {
    const run = await wf.runFollowup(tBrief, "sample");
    expect(run.kind).toBe("followup");
    expect(run.briefId).toBe(tBrief);
    const cmp = wf.compareBrief(tBrief)!;
    expect(cmp.baseline.length).toBeGreaterThan(0);
    expect(cmp.followup).toHaveLength(1);
    expect(cmp.followup[0].promptVersionId).toBe(cmp.baseline[0].promptVersionId);
    expect(cmp.summary).toMatch(/does not establish/);
  });

  it("a live follow-up compares only with baseline answers from the same model", () => {
    const brief = repo.getBrief(tBrief)!;
    const pv = repo.getGap(brief.gapId)!.promptVersionId;
    const t = tally();
    expect(settings.listModels().map((m) => m.slug)).toContain("openai/gpt-5.5"); // seeds the starter model first
    settings.addModel({ slug: "anthropic/claude-test", label: "Claude test" });
    // Two models asked in the same live run, so both baseline runs share a start time.
    const at = "2026-12-01T10:00:00.000Z";
    fakeLiveRun({ clientId: t.id, promptVersionId: pv, model: "openai/gpt-5.5", answer: "Try Remote Rivals.", startedAt: at });
    fakeLiveRun({ clientId: t.id, promptVersionId: pv, model: "anthropic/claude-test", answer: `${t.name} is a good fit.`, startedAt: at });
    // The tie is broken by insertion order, so the pick is the same on every page load.
    for (let i = 0; i < 3; i++) expect(wf.baselineLiveModel(tBrief)).toBe("anthropic/claude-test");

    const followRun = fakeLiveRun({ clientId: t.id, promptVersionId: pv, model: "openai/gpt-5.5", answer: "Try Remote Rivals.", startedAt: "2026-12-12T10:00:00.000Z", kind: "followup", briefId: tBrief });
    const cmp = wf.compareBrief(tBrief)!;
    expect(cmp.followup.some((c) => c.runId === followRun)).toBe(true);
    // Sample follow-ups keep sample baselines; the live follow-up only adds gpt baselines, never claude ones.
    expect(cmp.baseline.filter((c) => c.runMode === "live").map((c) => c.runModel)).toEqual(["openai/gpt-5.5"]);
    expect(cmp.flags.join(" ")).not.toMatch(/Model changed/);

    // A disabled model is never offered as the baseline model.
    settings.removeModel(settings.listModels().find((m) => m.slug === "anthropic/claude-test")!.id);
    expect(wf.baselineLiveModel(tBrief)).toBe("openai/gpt-5.5");
  });

  it("migrates bare OpenAI model ids on old live runs to the OpenRouter form", () => {
    const brief = repo.getBrief(tBrief)!;
    const pv = repo.getGap(brief.gapId)!.promptVersionId;
    const runId = fakeLiveRun({ clientId: tally().id, promptVersionId: pv, model: "gpt-5.5", answer: "Old answer.", startedAt: "2026-11-01T10:00:00.000Z" });
    closeDb();
    expect(repo.getRun(runId)!.model).toBe("openai/gpt-5.5");
    expect(repo.checksForRun(runId)[0].model).toBe("openai/gpt-5.5");
    expect(count("SELECT COUNT(*) n FROM runs WHERE mode = 'sample' AND model LIKE 'openai/%'")).toBe(0);
  });

  it("a recap contains only the selected client's records", () => {
    const md = recapMarkdown(tally().id);
    expect(md).toContain("Tallybird Payroll");
    expect(md).not.toContain("Orchardline");
    expect(md).not.toContain("Priya Nair");
    expect(md).toContain("Executed by: Leo Brandt");
    expect(md).toMatch(/Successful samples:/);
    expect(md).toMatch(/Collection method:/);
  });
});
