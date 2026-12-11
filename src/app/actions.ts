"use server";

import { z } from "zod";
import { act, parsed, safeBack } from "@/lib/action-kit";
import { generatePromptSuggestions } from "@/lib/generate/prompts";
import {
  createClient,
  createPrompt,
  editPromptText,
  getBrief,
  getClient,
  getPrompt,
  setGapAssessment,
  setManualMention,
  syncGapsForCheck,
  updateBriefContent,
  updateClient,
  updatePromptMeta,
} from "@/lib/repo";
import { executeRun, retryFailedChecks } from "@/lib/runs";
import { seedDemo } from "@/lib/seed";
import { listModels } from "@/lib/settings";
import {
  addStatusUpdate,
  approveBrief,
  confirmHandoff,
  draftBriefForGap,
  recordShipment,
  runFollowup,
} from "@/lib/workflow";

const lines = (s: string | undefined) =>
  (s ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
const csv = (s: string | undefined) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
const back = safeBack;
/** Live requests in flight at once across all models of one "Run checks". */
const LIVE_CONCURRENCY = 6;
const mode = z.enum(["sample", "live"]);
const ownerType = z.enum(["agency", "in_house"]);

/** Where a client form should land if its input is invalid: that client's page, or the portfolio. */
function clientPage(fd: FormData, tab: "playbook" | "prompts" | "runs") {
  const client = getClient(String(fd.get("clientId") ?? ""));
  return client ? `/clients/${client.slug}/${tab}` : "/";
}

/* ------------------------------------------------------------------ clients */

export async function createClientAction(fd: FormData) {
  const input = parsed(z
    .object({
      name: z.string().trim().min(2),
      slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/, "use lowercase letters, numbers and dashes"),
      domains: z.string().optional(),
      executionOwnerType: ownerType,
      executionOwnerName: z.string().trim().min(2),
      strategistName: z.string().trim().min(2),
      accountManagerName: z.string().trim().min(2),
    })
    , fd, "/clients/new");
  await act("/clients/new", () => {
    if (getClient(input.slug)) throw new Error("A client with that slug already exists");
    const client = createClient({
      ...input,
      templateId: null,
      aliases: [],
      domains: csv(input.domains),
      buyers: [],
      markets: [],
      services: [],
      competitors: [],
      brandFacts: [],
    });
    return { to: `/clients/${client.slug}/playbook`, notice: `${client.name} created. Add its buyers, markets, services and competitors in the playbook.` };
  });
}

/** "Name | primary" per line. */
function parseServices(text: string | undefined) {
  return lines(text).map((l) => {
    const [name, priority] = l.split("|").map((x) => x.trim());
    return { name, priority: priority?.toLowerCase() === "primary" ? ("primary" as const) : ("secondary" as const) };
  });
}

/** "Name | alias, alias | domain, domain" per line. */
function parseCompetitors(text: string | undefined) {
  return lines(text).map((l) => {
    const [name, aliases, domains] = l.split("|").map((x) => x.trim());
    return { name, aliases: csv(aliases), domains: csv(domains) };
  });
}

export async function updatePlaybookAction(fd: FormData) {
  const input = parsed(z
    .object({
      clientId: z.string().min(1),
      name: z.string().trim().min(2),
      aliases: z.string().optional(),
      domains: z.string().optional(),
      buyers: z.string().optional(),
      markets: z.string().optional(),
      services: z.string().optional(),
      competitors: z.string().optional(),
      brandFacts: z.string().optional(),
      executionOwnerType: ownerType,
      executionOwnerName: z.string().trim().min(2),
      strategistName: z.string().trim().min(2),
      accountManagerName: z.string().trim().min(2),
    })
    , fd, clientPage(fd, "playbook"));
  const client = getClient(input.clientId);
  await act(`/clients/${client?.slug}/playbook`, () => {
    if (!client) throw new Error("Client not found");
    updateClient(client.id, {
      name: input.name,
      aliases: csv(input.aliases),
      domains: csv(input.domains),
      buyers: lines(input.buyers),
      markets: csv(input.markets),
      services: parseServices(input.services),
      competitors: parseCompetitors(input.competitors),
      brandFacts: lines(input.brandFacts),
      executionOwnerType: input.executionOwnerType,
      executionOwnerName: input.executionOwnerName,
      strategistName: input.strategistName,
      accountManagerName: input.accountManagerName,
    });
    return `Playbook saved for ${input.name}. Other clients are unchanged.`;
  });
}

/* ------------------------------------------------------------------ prompts */

export async function generatePromptsAction(fd: FormData) {
  const input = parsed(z.object({ clientId: z.string(), service: z.string().optional(), note: z.string().max(1000).optional(), mode }), fd, clientPage(fd, "prompts"));
  const client = getClient(input.clientId);
  await act(`/clients/${client?.slug}/prompts`, async () => {
    if (!client) throw new Error("Client not found");
    const suggestions = await generatePromptSuggestions(client, input.service || null, input.note?.trim() || null, input.mode);
    for (const s of suggestions) {
      createPrompt({ clientId: client.id, text: s.text, status: "suggested", service: s.service, intent: s.intent, sourceNote: input.note?.trim() || null });
    }
    return `${suggestions.length} suggestions added for review (${input.mode === "live" ? "AI-assisted" : "editable templates"}).`;
  });
}

const promptFields = z.object({
  promptId: z.string(),
  text: z.string().trim().min(10, "write the full buyer question"),
  service: z.string().optional(),
  intent: z.string().optional(),
  back,
});

export async function approvePromptAction(fd: FormData) {
  const input = parsed(promptFields, fd);
  await act(input.back, () => {
    editPromptText(input.promptId, input.text);
    updatePromptMeta(input.promptId, { status: "approved", service: input.service || null, intent: input.intent || null });
    return "Prompt approved and added to the set.";
  });
}

export async function editPromptAction(fd: FormData) {
  const input = parsed(promptFields, fd);
  await act(input.back, () => {
    const { prompt, newVersion } = editPromptText(input.promptId, input.text);
    updatePromptMeta(input.promptId, { service: input.service || null, intent: input.intent || null });
    return newVersion
      ? `Saved as v${prompt.current.version}. Earlier answers keep the v${prompt.current.version - 1} wording.`
      : "Prompt updated.";
  });
}

export async function setPromptStatusAction(fd: FormData) {
  const input = parsed(z.object({ promptId: z.string(), status: z.enum(["approved", "archived"]), back }), fd);
  await act(input.back, () => {
    if (!getPrompt(input.promptId)) throw new Error("Prompt not found");
    updatePromptMeta(input.promptId, { status: input.status });
    return input.status === "archived" ? "Prompt removed from the approved set." : "Prompt restored.";
  });
}

export async function addPromptAction(fd: FormData) {
  const input = parsed(z
    .object({ clientId: z.string(), text: z.string().trim().min(10), service: z.string().optional(), intent: z.string().optional(), back })
    , fd);
  await act(input.back, () => {
    createPrompt({ clientId: input.clientId, text: input.text, status: "approved", service: input.service || null, intent: input.intent || null });
    return "Prompt added to the approved set.";
  });
}

/* --------------------------------------------------------------------- runs */

export async function runChecksAction(fd: FormData) {
  const input = parsed(z.object({ clientId: z.string(), mode }), fd, clientPage(fd, "runs"));
  const client = getClient(input.clientId);
  const slugs = fd.getAll("models").map(String).filter(Boolean);
  await act(`/clients/${client?.slug}/runs`, async () => {
    if (input.mode === "sample") {
      const run = await executeRun({ clientId: input.clientId, mode: "sample" });
      return { to: `/runs/${run.id}`, notice: `Run finished: ${run.status}.` };
    }
    // One run per model, asked in parallel, so each model's sample stays separate and comparable.
    const enabled = new Set(listModels({ enabledOnly: true }).map((m) => m.slug));
    const chosen = [...new Set(slugs)];
    if (chosen.length === 0) throw new Error("Tick at least one model to run.");
    const unknown = chosen.filter((s) => !enabled.has(s));
    if (unknown.length) throw new Error(`Not an enabled model: ${unknown.join(", ")}.`);
    // Share one budget of live requests across the parallel runs, so ticking more models doesn't multiply the load.
    const concurrency = Math.max(1, Math.floor(LIVE_CONCURRENCY / chosen.length));
    const settled = await Promise.allSettled(chosen.map((model) => executeRun({ clientId: input.clientId, mode: "live", model, concurrency })));
    const done = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = settled.flatMap((r, i) => (r.status === "rejected" ? [`${chosen[i]}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`] : []));
    if (done.length === 0) throw new Error(`No run finished. ${failed.join("; ")}`);
    const failNote = failed.length ? ` Could not run ${failed.join("; ")}.` : "";
    if (done.length === 1 && failed.length === 0) return { to: `/runs/${done[0].id}`, notice: `Run finished: ${done[0].status}.` };
    return `${done.length} live run${done.length === 1 ? "" : "s"} finished: ${done.map((r) => `${r.model} ${r.status}`).join(", ")}.${failNote}`;
  });
}

export async function retryRunAction(fd: FormData) {
  const input = parsed(z.object({ runId: z.string() }), fd);
  await act(`/runs/${input.runId}`, async () => {
    const run = await retryFailedChecks(input.runId);
    return `Retried failed checks. Run is now ${run.status}.`;
  });
}

export async function correctMentionAction(fd: FormData) {
  const input = parsed(z.object({ mentionId: z.string(), value: z.enum(["auto", "present", "absent"]), note: z.string().max(300).optional(), back }), fd);
  await act(input.back, () => {
    const checkId = setManualMention(input.mentionId, input.value === "auto" ? null : input.value === "present", input.note?.trim() || null);
    syncGapsForCheck(checkId);
    return "Mention corrected. Metrics and gaps updated.";
  });
}

/* --------------------------------------------------------------------- gaps */

export async function assessGapAction(fd: FormData) {
  const input = parsed(z.object({ gapId: z.string(), field: z.enum(["isRecommendation", "actionable"]), value: z.enum(["yes", "no", "clear"]), back }), fd);
  await act(input.back, () => {
    setGapAssessment(input.gapId, { [input.field]: input.value === "clear" ? null : input.value === "yes" });
    return "Assessment saved.";
  });
}

export async function overrideGapAction(fd: FormData) {
  const input = parsed(z
    .object({ gapId: z.string(), score: z.string().optional(), note: z.string().max(500).optional(), clear: z.string().optional(), back })
    , fd);
  await act(input.back, () => {
    if (input.clear) {
      setGapAssessment(input.gapId, { override: null });
      return "Override removed.";
    }
    const score = Number(input.score);
    if (!Number.isFinite(score)) throw new Error("Enter a numeric priority score.");
    if (!input.note?.trim()) throw new Error("An override needs a note explaining why.");
    setGapAssessment(input.gapId, { override: { score, note: input.note.trim() } });
    return "Priority override recorded.";
  });
}

/* ------------------------------------------------------------------- briefs */

export async function draftBriefAction(fd: FormData) {
  const input = parsed(z.object({ gapId: z.string(), type: z.enum(["page_update", "outreach", "correction"]), mode, back }), fd);
  await act(input.back, async () => {
    const brief = await draftBriefForGap(input.gapId, input.type, input.mode);
    return { to: `/briefs/${brief.id}`, notice: "Draft created. It stays in the review queue until approved." };
  });
}

export async function saveBriefAction(fd: FormData) {
  const input = parsed(z
    .object({
      briefId: z.string(),
      type: z.enum(["page_update", "outreach", "correction"]),
      title: z.string().trim().min(3),
      buyerQuestion: z.string().trim().min(3),
      evidence: z.string().trim().min(3),
      target: z.string().trim(),
      recommendedAction: z.string().trim().min(3),
      deliverable: z.string().trim().min(3),
      effort: z.string().trim().min(1),
    })
    , fd);
  await act(`/briefs/${input.briefId}`, () => {
    const brief = getBrief(input.briefId);
    if (!brief) throw new Error("Brief not found");
    if (brief.status === "shipped") throw new Error("Shipped briefs are read-only.");
    const { briefId, ...content } = input;
    updateBriefContent(briefId, content);
    return "Brief saved.";
  });
}

export async function approveBriefAction(fd: FormData) {
  const input = parsed(z.object({ briefId: z.string(), approver: z.string().trim().min(2) }), fd);
  await act(`/briefs/${input.briefId}`, () => {
    approveBrief(input.briefId, input.approver);
    return "Approved. Review the route, then confirm the handoff.";
  });
}

export async function handoffAction(fd: FormData) {
  const input = parsed(z.object({ briefId: z.string(), ownerType, ownerName: z.string().trim().min(2), actor: z.string().trim().min(2) }), fd);
  await act(`/briefs/${input.briefId}`, () => {
    const before = getBrief(input.briefId);
    confirmHandoff(input.briefId, { ownerType: input.ownerType, ownerName: input.ownerName }, input.actor);
    return before?.status === "with_owner" ? `Reassigned to ${input.ownerName}. Same work item, no duplicate.` : `Handed off to ${input.ownerName}.`;
  });
}

export async function statusUpdateAction(fd: FormData) {
  const input = parsed(z
    .object({ briefId: z.string(), author: z.string().trim().min(2), body: z.string().max(2000).optional(), nextAction: z.string().max(300).optional(), waitingOnClient: z.string().optional() })
    , fd);
  await act(`/briefs/${input.briefId}`, () => {
    addStatusUpdate(input.briefId, { author: input.author, body: input.body ?? "", nextAction: input.nextAction, waitingOnClient: input.waitingOnClient === "on" });
    return "Status updated.";
  });
}

export async function shipAction(fd: FormData) {
  const input = parsed(z
    .object({ briefId: z.string(), url: z.string().trim().url(), shippedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), followupDue: z.string().optional(), author: z.string().trim().min(2) })
    , fd);
  await act(`/briefs/${input.briefId}`, () => {
    recordShipment(input.briefId, { url: input.url, shippedAt: input.shippedAt, followupDue: input.followupDue || undefined, author: input.author });
    return "Shipment recorded. The follow-up check is now in the due queue.";
  });
}

export async function followupAction(fd: FormData) {
  const input = parsed(z.object({ briefId: z.string(), mode, model: z.string().optional() }), fd);
  await act(`/briefs/${input.briefId}`, async () => {
    if (input.model && !listModels({ enabledOnly: true }).some((m) => m.slug === input.model)) throw new Error(`Not an enabled model: ${input.model}.`);
    const run = await runFollowup(input.briefId, input.mode, input.model || undefined);
    return `Follow-up run ${run.status}. Comparison updated below.`;
  });
}

/* --------------------------------------------------------------------- demo */

export async function resetDemoAction() {
  await act(
    "/",
    async () => {
      await seedDemo();
      return "Demo data reset: two fictional clients with a seeded sample run from three weeks ago. Users and settings are unchanged.";
    },
    "admin",
  );
}
