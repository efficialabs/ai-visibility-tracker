"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { generatePromptSuggestions } from "@/lib/generate/prompts";
import {
  createClient,
  createPrompt,
  editPromptText,
  getBrief,
  getClient,
  getPrompt,
  listTemplates,
  setGapAssessment,
  setManualMention,
  syncGapsForCheck,
  updateBriefContent,
  updateClient,
  updatePromptMeta,
} from "@/lib/repo";
import { executeRun, retryFailedChecks } from "@/lib/runs";
import { seedDemo } from "@/lib/seed";
import {
  addStatusUpdate,
  approveBrief,
  confirmHandoff,
  draftBriefForGap,
  recordShipment,
  runFollowup,
} from "@/lib/workflow";

type Outcome = string | { to: string; notice?: string } | void;

function withParams(path: string, params: Record<string, string | undefined>) {
  const [base, query = ""] = path.split("?");
  const sp = new URLSearchParams(query);
  sp.delete("notice");
  sp.delete("error");
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Run an action, then redirect back with a notice or error. redirect() must stay outside try/catch. */
async function act(back: string, fn: () => Promise<Outcome> | Outcome): Promise<never> {
  let to = back;
  let notice: string | undefined;
  let error: string | undefined;
  try {
    const out = await fn();
    if (typeof out === "string") notice = out;
    else if (out) {
      to = out.to;
      notice = out.notice;
    }
  } catch (e) {
    error = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : e instanceof Error ? e.message : String(e);
  }
  revalidatePath("/", "layout");
  redirect(withParams(to, { notice, error }));
}

const form = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith("$ACTION")));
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
const back = z.string().startsWith("/");
const mode = z.enum(["sample", "live"]);
const ownerType = z.enum(["agency", "in_house"]);

/* ------------------------------------------------------------------ clients */

export async function createClientAction(fd: FormData) {
  const input = z
    .object({
      name: z.string().trim().min(2),
      slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/, "use lowercase letters, numbers and dashes"),
      templateId: z.string().min(1),
      domains: z.string().optional(),
      executionOwnerType: ownerType,
      executionOwnerName: z.string().trim().min(2),
      strategistName: z.string().trim().min(2),
      accountManagerName: z.string().trim().min(2),
    })
    .parse(form(fd));
  await act("/clients/new", () => {
    const template = listTemplates().find((t) => t.id === input.templateId);
    if (!template) throw new Error("Template not found");
    if (getClient(input.slug)) throw new Error("A client with that slug already exists");
    const client = createClient({
      ...input,
      aliases: [],
      domains: csv(input.domains),
      buyers: template.data.buyers,
      markets: template.data.markets,
      services: template.data.services,
      competitors: template.data.competitors,
      brandFacts: [],
    });
    return { to: `/clients/${client.slug}/playbook`, notice: `${client.name} created from the ${template.name} template. Review the playbook.` };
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
  const input = z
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
    .parse(form(fd));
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
  const input = z.object({ clientId: z.string(), service: z.string().optional(), note: z.string().max(1000).optional(), mode }).parse(form(fd));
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
  const input = promptFields.parse(form(fd));
  await act(input.back, () => {
    editPromptText(input.promptId, input.text);
    updatePromptMeta(input.promptId, { status: "approved", service: input.service || null, intent: input.intent || null });
    return "Prompt approved and added to the set.";
  });
}

export async function editPromptAction(fd: FormData) {
  const input = promptFields.parse(form(fd));
  await act(input.back, () => {
    const { prompt, newVersion } = editPromptText(input.promptId, input.text);
    updatePromptMeta(input.promptId, { service: input.service || null, intent: input.intent || null });
    return newVersion
      ? `Saved as v${prompt.current.version}. Earlier answers keep the v${prompt.current.version - 1} wording.`
      : "Prompt updated.";
  });
}

export async function setPromptStatusAction(fd: FormData) {
  const input = z.object({ promptId: z.string(), status: z.enum(["approved", "archived"]), back }).parse(form(fd));
  await act(input.back, () => {
    if (!getPrompt(input.promptId)) throw new Error("Prompt not found");
    updatePromptMeta(input.promptId, { status: input.status });
    return input.status === "archived" ? "Prompt removed from the approved set." : "Prompt restored.";
  });
}

export async function addPromptAction(fd: FormData) {
  const input = z
    .object({ clientId: z.string(), text: z.string().trim().min(10), service: z.string().optional(), intent: z.string().optional(), back })
    .parse(form(fd));
  await act(input.back, () => {
    createPrompt({ clientId: input.clientId, text: input.text, status: "approved", service: input.service || null, intent: input.intent || null });
    return "Prompt added to the approved set.";
  });
}

/* --------------------------------------------------------------------- runs */

export async function runChecksAction(fd: FormData) {
  const input = z.object({ clientId: z.string(), mode }).parse(form(fd));
  const client = getClient(input.clientId);
  await act(`/clients/${client?.slug}/runs`, async () => {
    const run = await executeRun({ clientId: input.clientId, mode: input.mode });
    return { to: `/runs/${run.id}`, notice: `Run finished: ${run.status}.` };
  });
}

export async function retryRunAction(fd: FormData) {
  const input = z.object({ runId: z.string() }).parse(form(fd));
  await act(`/runs/${input.runId}`, async () => {
    const run = await retryFailedChecks(input.runId);
    return `Retried failed checks. Run is now ${run.status}.`;
  });
}

export async function correctMentionAction(fd: FormData) {
  const input = z.object({ mentionId: z.string(), value: z.enum(["auto", "present", "absent"]), note: z.string().max(300).optional(), back }).parse(form(fd));
  await act(input.back, () => {
    const checkId = setManualMention(input.mentionId, input.value === "auto" ? null : input.value === "present", input.note?.trim() || null);
    syncGapsForCheck(checkId);
    return "Mention corrected. Metrics and gaps updated.";
  });
}

/* --------------------------------------------------------------------- gaps */

export async function assessGapAction(fd: FormData) {
  const input = z.object({ gapId: z.string(), field: z.enum(["isRecommendation", "actionable"]), value: z.enum(["yes", "no", "clear"]), back }).parse(form(fd));
  await act(input.back, () => {
    setGapAssessment(input.gapId, { [input.field]: input.value === "clear" ? null : input.value === "yes" });
    return "Assessment saved.";
  });
}

export async function overrideGapAction(fd: FormData) {
  const input = z
    .object({ gapId: z.string(), score: z.string().optional(), note: z.string().max(500).optional(), clear: z.string().optional(), back })
    .parse(form(fd));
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
  const input = z.object({ gapId: z.string(), type: z.enum(["page_update", "outreach", "correction"]), mode, back }).parse(form(fd));
  await act(input.back, async () => {
    const brief = await draftBriefForGap(input.gapId, input.type, input.mode);
    return { to: `/briefs/${brief.id}`, notice: "Draft created. It stays in the review queue until approved." };
  });
}

export async function saveBriefAction(fd: FormData) {
  const input = z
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
    .parse(form(fd));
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
  const input = z.object({ briefId: z.string(), approver: z.string().trim().min(2) }).parse(form(fd));
  await act(`/briefs/${input.briefId}`, () => {
    approveBrief(input.briefId, input.approver);
    return "Approved. Review the route, then confirm the handoff.";
  });
}

export async function handoffAction(fd: FormData) {
  const input = z.object({ briefId: z.string(), ownerType, ownerName: z.string().trim().min(2), actor: z.string().trim().min(2) }).parse(form(fd));
  await act(`/briefs/${input.briefId}`, () => {
    const before = getBrief(input.briefId);
    confirmHandoff(input.briefId, { ownerType: input.ownerType, ownerName: input.ownerName }, input.actor);
    return before?.status === "with_owner" ? `Reassigned to ${input.ownerName}. Same work item, no duplicate.` : `Handed off to ${input.ownerName}.`;
  });
}

export async function statusUpdateAction(fd: FormData) {
  const input = z
    .object({ briefId: z.string(), author: z.string().trim().min(2), body: z.string().max(2000).optional(), nextAction: z.string().max(300).optional(), waitingOnClient: z.string().optional() })
    .parse(form(fd));
  await act(`/briefs/${input.briefId}`, () => {
    addStatusUpdate(input.briefId, { author: input.author, body: input.body ?? "", nextAction: input.nextAction, waitingOnClient: input.waitingOnClient === "on" });
    return "Status updated.";
  });
}

export async function shipAction(fd: FormData) {
  const input = z
    .object({ briefId: z.string(), url: z.string().trim().url(), shippedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), followupDue: z.string().optional(), author: z.string().trim().min(2) })
    .parse(form(fd));
  await act(`/briefs/${input.briefId}`, () => {
    recordShipment(input.briefId, { url: input.url, shippedAt: input.shippedAt, followupDue: input.followupDue || undefined, author: input.author });
    return "Shipment recorded. The follow-up check is now in the due queue.";
  });
}

export async function followupAction(fd: FormData) {
  const input = z.object({ briefId: z.string(), mode }).parse(form(fd));
  await act(`/briefs/${input.briefId}`, async () => {
    const run = await runFollowup(input.briefId, input.mode);
    return `Follow-up run ${run.status}. Comparison updated below.`;
  });
}

/* --------------------------------------------------------------------- demo */

export async function resetDemoAction() {
  await act("/", async () => {
    await seedDemo();
    return "Demo data reset: two fictional clients with a seeded sample run from three weeks ago.";
  });
}
