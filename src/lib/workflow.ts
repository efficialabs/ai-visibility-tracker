import { now } from "@/db";
import { comparabilityFlags } from "./comparability";
import { addDays } from "./format";
import { draftBriefContent, excerptFor } from "./generate/briefs";
import { mentionRate, ownedCitationRate, type MetricCheck } from "./metrics";
import {
  addBriefNote,
  checksForPromptVersion,
  followupRunsForBrief,
  getBrief,
  getClient,
  getGap,
  insertBrief,
  patchBrief,
  type EvidenceCheck,
} from "./repo";
import { resolveRoute, type Route } from "./routing";
import { workflowRules } from "./rules";
import { executeRun } from "./runs";
import { listModels } from "./settings";
import { OWNER_TYPE_LABEL, type Brief, type BriefType, type Mode, type OwnerType } from "./types";

export const toMetricCheck = (c: EvidenceCheck): MetricCheck => ({
  status: c.status,
  mentions: c.mentions.map((m) => ({ brand: m.brand, isClient: m.isClient, present: m.present })),
  hasOwnedCitation: c.citations.some((x) => x.isOwned),
});

export async function draftBriefForGap(gapId: string, type: BriefType, mode: Mode): Promise<Brief> {
  const gap = getGap(gapId);
  if (!gap) throw new Error("Gap not found");
  const client = getClient(gap.clientId)!;
  const checks = checksForPromptVersion(gap.promptVersionId);
  const { content, draftMethod } = await draftBriefContent(type, client, gap, checks, mode);
  const brief = insertBrief({
    ...content,
    clientId: client.id,
    gapId,
    draftMethod,
    followupOwner: client.strategistName,
    nextAction: `${client.strategistName} to review and approve the brief`,
  });
  addBriefNote(brief.id, client.strategistName, `Brief drafted (${draftMethod === "template" ? "editable template" : draftMethod}).`);
  return brief;
}

/** Human approval gate: a draft cannot be handed off until a strategist approves it. */
export function approveBrief(briefId: string, approver: string) {
  const brief = getBrief(briefId);
  if (!brief) throw new Error("Brief not found");
  if (brief.status !== "draft") throw new Error("Only a draft can be approved.");
  patchBrief(briefId, { status: "approved", approvedAt: now(), nextAction: "Confirm the handoff to the execution owner" });
  addBriefNote(briefId, approver, "Brief approved for handoff.");
}

export function previewRoute(briefId: string, override?: { ownerType: OwnerType; ownerName: string }): Route {
  const brief = getBrief(briefId);
  if (!brief) throw new Error("Brief not found");
  const client = getClient(brief.clientId)!;
  return resolveRoute(
    {
      clientName: client.name,
      executionOwnerType: client.executionOwnerType,
      executionOwnerName: client.executionOwnerName,
      strategistName: client.strategistName,
    },
    override,
  );
}

/**
 * Hand an approved brief to its execution owner, or reassign one already with an owner.
 * Always updates the same brief: reassignment never creates a duplicate work item.
 */
export function confirmHandoff(briefId: string, override: { ownerType: OwnerType; ownerName: string } | undefined, actor: string) {
  const brief = getBrief(briefId);
  if (!brief) throw new Error("Brief not found");
  if (brief.status === "draft") throw new Error("Approve the brief before handing it off.");
  if (brief.status === "shipped") throw new Error("This work has already shipped.");
  const route = previewRoute(briefId, override);
  const client = getClient(brief.clientId)!;
  const isReassign = brief.status === "with_owner";
  const ownerLabel = `${route.ownerName} (${OWNER_TYPE_LABEL[route.ownerType]})`;
  patchBrief(briefId, {
    status: "with_owner",
    ownerType: route.ownerType,
    ownerName: route.ownerName,
    followupOwner: route.followupOwner,
    handedOffAt: now(),
    waitingOnClient: route.ownerType === "in_house",
    nextAction:
      route.ownerType === "agency"
        ? `${route.ownerName} to deliver: ${brief.deliverable}`
        : `${client.accountManagerName} to share the Markdown brief and collect status from ${route.ownerName}`,
  });
  addBriefNote(
    briefId,
    actor,
    isReassign
      ? `Reassigned from ${brief.ownerName} (${OWNER_TYPE_LABEL[brief.ownerType!]}) to ${ownerLabel}.`
      : `Handed off to ${ownerLabel}. ${route.channel === "client_markdown" ? "Client-ready Markdown brief exported for manual sharing." : "Assigned internally."}`,
  );
}

export function addStatusUpdate(briefId: string, input: { author: string; body: string; nextAction?: string; waitingOnClient?: boolean }) {
  const brief = getBrief(briefId);
  if (!brief) throw new Error("Brief not found");
  patchBrief(briefId, {
    nextAction: input.nextAction?.trim() || brief.nextAction,
    waitingOnClient: input.waitingOnClient ?? brief.waitingOnClient,
  });
  if (input.body.trim()) addBriefNote(briefId, input.author, input.body.trim());
}

export function recordShipment(briefId: string, input: { url: string; shippedAt: string; author: string; followupDue?: string }) {
  const brief = getBrief(briefId);
  if (!brief) throw new Error("Brief not found");
  if (brief.status !== "with_owner") throw new Error("Only work that is with an owner can be marked shipped.");
  const shippedAt = new Date(input.shippedAt).toISOString();
  const due = input.followupDue ? new Date(input.followupDue).toISOString() : addDays(shippedAt, workflowRules().followupDays);
  const client = getClient(brief.clientId)!;
  patchBrief(briefId, {
    status: "shipped",
    shippedUrl: input.url,
    shippedAt,
    followupDue: due,
    waitingOnClient: false,
    nextAction: `${brief.followupOwner} to rerun the original prompt and compare`,
  });
  addBriefNote(briefId, input.author, `Shipped: ${input.url}. Follow-up check due. Owner: ${brief.followupOwner} (${client.name}).`);
}

/**
 * The model of the latest successful live baseline answer to this gap's question, so a live follow-up asks the same model.
 * Only models still enabled are returned; checks are ordered by run start then insertion, so the pick is stable.
 */
export function baselineLiveModel(briefId: string): string | null {
  const brief = getBrief(briefId);
  if (!brief) return null;
  const gap = getGap(brief.gapId);
  if (!gap) return null;
  const enabled = new Set(listModels({ enabledOnly: true }).map((m) => m.slug));
  const live = checksForPromptVersion(gap.promptVersionId).filter(
    (c) => c.runKind === "baseline" && c.runMode === "live" && c.status === "success" && c.runModel && enabled.has(c.runModel),
  );
  return live.at(-1)?.runModel ?? null;
}

export async function runFollowup(briefId: string, mode: Mode, model?: string) {
  const brief = getBrief(briefId);
  if (!brief) throw new Error("Brief not found");
  if (brief.status !== "shipped") throw new Error("Record the shipment before running a follow-up.");
  const gap = getGap(brief.gapId)!;
  const liveModel = mode === "live" ? (model ?? baselineLiveModel(briefId) ?? undefined) : undefined;
  const run = await executeRun({ clientId: brief.clientId, mode, kind: "followup", briefId, promptVersionIds: [gap.promptVersionId], model: liveModel });
  addBriefNote(briefId, brief.followupOwner, `Follow-up check run (${mode === "live" ? `live, ${run.model}` : mode}). Status: ${run.status}.`);
  patchBrief(briefId, { nextAction: `${brief.followupOwner} to review the comparison and decide next steps` });
  return run;
}

export interface Comparison {
  baseline: EvidenceCheck[];
  followup: EvidenceCheck[];
  clientName: string;
  competitor: string;
  baselineClient: ReturnType<typeof mentionRate>;
  followupClient: ReturnType<typeof mentionRate>;
  baselineCompetitor: ReturnType<typeof mentionRate>;
  followupCompetitor: ReturnType<typeof mentionRate>;
  baselineOwned: ReturnType<typeof ownedCitationRate>;
  followupOwned: ReturnType<typeof ownedCitationRate>;
  flags: string[];
  excerpts: { side: "Baseline" | "Follow-up"; checkId: string; date: string; mode: Mode; text: string }[];
  summary: string;
}

/** Baseline = answers to the brief's prompt version before follow-up; follow-up = runs linked to the brief. */
export function compareBrief(briefId: string): Comparison | null {
  const brief = getBrief(briefId);
  if (!brief) return null;
  const gap = getGap(brief.gapId)!;
  const client = getClient(brief.clientId)!;
  const followupRunIds = new Set(followupRunsForBrief(briefId).map((r) => r.id));
  const all = checksForPromptVersion(gap.promptVersionId);
  const followup = all.filter((c) => followupRunIds.has(c.runId));
  if (followup.length === 0) return null;
  // Like-for-like: compare against baseline answers from the same mode and (for live) the same model as the follow-up.
  // A live baseline may ask several models at once; pooling them against one follow-up model would skew the rates.
  const allBaseline = all.filter((c) => c.runKind === "baseline");
  const sameSetup = (b: EvidenceCheck) => followup.some((f) => f.runMode === b.runMode && (f.runMode !== "live" || f.runModel === b.runModel));
  const matched = allBaseline.filter(sameSetup);
  // Nothing matches (e.g. a model never used at baseline): fall back to every baseline answer; the flags say what differs.
  const baseline = matched.length ? matched : allBaseline;
  const m = (cs: EvidenceCheck[]) => cs.map(toMetricCheck);
  const side = (cs: EvidenceCheck[]) => ({
    checks: cs.map((c) => ({
      promptVersionId: c.promptVersionId,
      promptVersion: c.promptVersion,
      collectionMethod: c.collectionMethod,
      mode: c.runMode,
      status: c.status,
      model: c.runModel ?? c.model,
    })),
  });
  const bc = mentionRate(m(baseline), client.name);
  const fc = mentionRate(m(followup), client.name);
  const describe = (r: ReturnType<typeof mentionRate>) => (r.rate === null ? "no successful answers" : `${r.numerator} of ${r.denominator}`);
  const latest = (cs: EvidenceCheck[]) => cs.filter((c) => c.status === "success").slice(-1);
  return {
    baseline,
    followup,
    clientName: client.name,
    competitor: gap.competitor,
    baselineClient: bc,
    followupClient: fc,
    baselineCompetitor: mentionRate(m(baseline), gap.competitor),
    followupCompetitor: mentionRate(m(followup), gap.competitor),
    baselineOwned: ownedCitationRate(m(baseline)),
    followupOwned: ownedCitationRate(m(followup)),
    flags: comparabilityFlags(side(baseline), side(followup)),
    excerpts: [
      ...latest(baseline).map((c) => ({ side: "Baseline" as const, checkId: c.id, date: c.runStartedAt, mode: c.runMode, text: excerptFor(c.answer ?? "", gap.competitor, 3) })),
      ...latest(followup).map((c) => ({ side: "Follow-up" as const, checkId: c.id, date: c.runStartedAt, mode: c.runMode, text: excerptFor(c.answer ?? "", client.name, 3) })),
    ],
    summary: `${client.name} appeared in ${describe(bc)} baseline answers and ${describe(fc)} follow-up answers to this question. This describes the sampled answers only and does not establish that the shipped work caused the change.`,
  };
}
