import { getDb, json, newId, now, tx } from "@/db";
import { scoreGap, type PriorityResult } from "./priority";
import { priorityRules } from "./rules";
import type {
  Brief,
  BriefNote,
  Check,
  Citation,
  Client,
  Competitor,
  Mention,
  Mode,
  OwnerType,
  Prompt,
  PromptVersion,
  Run,
  Service,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const bool = (v: unknown) => v === 1 || v === true;
const nbool = (v: unknown) => (v === null || v === undefined ? null : bool(v));

/* ---------------------------------------------------------------- templates */

export interface IndustryTemplate {
  id: string;
  name: string;
  data: {
    description?: string;
    buyers: string[];
    markets: string[];
    services: Service[];
    competitors: Competitor[];
  };
}

export function listTemplates(): IndustryTemplate[] {
  return getDb()
    .prepare("SELECT * FROM industry_templates ORDER BY name")
    .all()
    .map((r: any) => ({ id: r.id, name: r.name, data: json(r.data, {} as IndustryTemplate["data"]) }));
}

export function upsertTemplate(t: IndustryTemplate) {
  getDb()
    .prepare("INSERT INTO industry_templates (id, name, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data")
    .run(t.id, t.name, JSON.stringify(t.data));
}

/* ------------------------------------------------------------------ clients */

const toClient = (r: Row): Client => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  templateId: r.template_id,
  aliases: json(r.aliases, []),
  domains: json(r.domains, []),
  buyers: json(r.buyers, []),
  markets: json(r.markets, []),
  services: json(r.services, []),
  competitors: json(r.competitors, []),
  brandFacts: json(r.brand_facts, []),
  executionOwnerType: r.execution_owner_type,
  executionOwnerName: r.execution_owner_name,
  strategistName: r.strategist_name,
  accountManagerName: r.account_manager_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listClients(): Client[] {
  return getDb().prepare("SELECT * FROM clients ORDER BY name").all().map((r) => toClient(r as Row));
}

export function getClient(idOrSlug: string): Client | null {
  const r = getDb().prepare("SELECT * FROM clients WHERE id = ? OR slug = ?").get(idOrSlug, idOrSlug) as Row | undefined;
  return r ? toClient(r) : null;
}

export type ClientInput = Omit<Client, "id" | "createdAt" | "updatedAt">;

export function createClient(input: ClientInput, id = newId("cli")): Client {
  const t = now();
  getDb()
    .prepare(
      `INSERT INTO clients (id, slug, name, template_id, aliases, domains, buyers, markets, services, competitors, brand_facts,
        execution_owner_type, execution_owner_name, strategist_name, account_manager_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.slug,
      input.name,
      input.templateId,
      JSON.stringify(input.aliases),
      JSON.stringify(input.domains),
      JSON.stringify(input.buyers),
      JSON.stringify(input.markets),
      JSON.stringify(input.services),
      JSON.stringify(input.competitors),
      JSON.stringify(input.brandFacts),
      input.executionOwnerType,
      input.executionOwnerName,
      input.strategistName,
      input.accountManagerName,
      t,
      t,
    );
  return getClient(id)!;
}

/** Updates one client's playbook. Only this client's row is touched. */
export function updateClient(id: string, input: Omit<ClientInput, "slug" | "templateId">): Client {
  getDb()
    .prepare(
      `UPDATE clients SET name = ?, aliases = ?, domains = ?, buyers = ?, markets = ?, services = ?, competitors = ?, brand_facts = ?,
        execution_owner_type = ?, execution_owner_name = ?, strategist_name = ?, account_manager_name = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      input.name,
      JSON.stringify(input.aliases),
      JSON.stringify(input.domains),
      JSON.stringify(input.buyers),
      JSON.stringify(input.markets),
      JSON.stringify(input.services),
      JSON.stringify(input.competitors),
      JSON.stringify(input.brandFacts),
      input.executionOwnerType,
      input.executionOwnerName,
      input.strategistName,
      input.accountManagerName,
      now(),
      id,
    );
  return getClient(id)!;
}

export function servicePriorityFor(client: Client, service: string | null): "primary" | "secondary" | "untagged" {
  if (!service) return "untagged";
  return client.services.find((s) => s.name === service)?.priority ?? "untagged";
}

/* ------------------------------------------------------------------ prompts */

const toVersion = (r: Row): PromptVersion => ({
  id: r.id,
  promptId: r.prompt_id,
  version: r.version,
  text: r.text,
  createdAt: r.created_at,
});

function hydratePrompt(r: Row): Prompt {
  const db = getDb();
  const versions = db
    .prepare("SELECT * FROM prompt_versions WHERE prompt_id = ? ORDER BY version")
    .all(r.id)
    .map((v) => toVersion(v as Row));
  const checkCount = (
    db
      .prepare("SELECT COUNT(*) n FROM checks c JOIN prompt_versions pv ON pv.id = c.prompt_version_id WHERE pv.prompt_id = ?")
      .get(r.id) as Row
  ).n;
  return {
    id: r.id,
    clientId: r.client_id,
    status: r.status,
    service: r.service,
    intent: r.intent,
    sourceNote: r.source_note,
    fixtureKey: r.fixture_key,
    createdAt: r.created_at,
    versions,
    current: versions[versions.length - 1],
    checkCount,
  };
}

export function listPrompts(clientId: string, status?: Prompt["status"]): Prompt[] {
  const rows = status
    ? getDb().prepare("SELECT * FROM prompts WHERE client_id = ? AND status = ? ORDER BY created_at").all(clientId, status)
    : getDb().prepare("SELECT * FROM prompts WHERE client_id = ? ORDER BY created_at").all(clientId);
  return rows.map((r) => hydratePrompt(r as Row));
}

export function getPrompt(id: string): Prompt | null {
  const r = getDb().prepare("SELECT * FROM prompts WHERE id = ?").get(id) as Row | undefined;
  return r ? hydratePrompt(r) : null;
}

export function getPromptVersion(id: string): (PromptVersion & { clientId: string; service: string | null; intent: string | null; fixtureKey: string | null }) | null {
  const r = getDb()
    .prepare(
      "SELECT pv.*, p.client_id, p.service, p.intent, p.fixture_key FROM prompt_versions pv JOIN prompts p ON p.id = pv.prompt_id WHERE pv.id = ?",
    )
    .get(id) as Row | undefined;
  return r ? { ...toVersion(r), clientId: r.client_id, service: r.service, intent: r.intent, fixtureKey: r.fixture_key } : null;
}

export function createPrompt(input: {
  clientId: string;
  text: string;
  status: Prompt["status"];
  service?: string | null;
  intent?: string | null;
  sourceNote?: string | null;
  fixtureKey?: string | null;
  id?: string;
}): Prompt {
  const id = input.id ?? newId("prm");
  const t = now();
  tx(() => {
    getDb()
      .prepare("INSERT INTO prompts (id, client_id, status, service, intent, source_note, fixture_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, input.clientId, input.status, input.service ?? null, input.intent ?? null, input.sourceNote ?? null, input.fixtureKey ?? null, t);
    getDb()
      .prepare("INSERT INTO prompt_versions (id, prompt_id, version, text, created_at) VALUES (?, ?, 1, ?, ?)")
      .run(newId("pv"), id, input.text.trim(), t);
  });
  return getPrompt(id)!;
}

/**
 * Edit a prompt's wording. If the current version has been run, a new version is created so
 * historical answers keep the exact wording they were asked with; otherwise it is edited in place.
 */
export function editPromptText(promptId: string, text: string): { prompt: Prompt; newVersion: boolean } {
  const prompt = getPrompt(promptId);
  if (!prompt) throw new Error("Prompt not found");
  const clean = text.trim();
  if (clean === prompt.current.text) return { prompt, newVersion: false };
  const db = getDb();
  const used = (db.prepare("SELECT COUNT(*) n FROM checks WHERE prompt_version_id = ?").get(prompt.current.id) as Row).n > 0;
  if (used) {
    db.prepare("INSERT INTO prompt_versions (id, prompt_id, version, text, created_at) VALUES (?, ?, ?, ?, ?)").run(
      newId("pv"),
      promptId,
      prompt.current.version + 1,
      clean,
      now(),
    );
  } else {
    db.prepare("UPDATE prompt_versions SET text = ? WHERE id = ?").run(clean, prompt.current.id);
  }
  return { prompt: getPrompt(promptId)!, newVersion: used };
}

export function updatePromptMeta(promptId: string, meta: { status?: Prompt["status"]; service?: string | null; intent?: string | null }) {
  const p = getPrompt(promptId);
  if (!p) throw new Error("Prompt not found");
  getDb()
    .prepare("UPDATE prompts SET status = ?, service = ?, intent = ? WHERE id = ?")
    .run(meta.status ?? p.status, meta.service === undefined ? p.service : meta.service, meta.intent === undefined ? p.intent : meta.intent, promptId);
}

/* --------------------------------------------------------------------- runs */

const toRun = (r: Row): Run => ({
  id: r.id,
  clientId: r.client_id,
  kind: r.kind,
  mode: r.mode,
  collectionMethod: r.collection_method,
  model: r.model,
  status: r.status,
  briefId: r.brief_id,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
});

export function listRuns(clientId: string): Run[] {
  return getDb().prepare("SELECT * FROM runs WHERE client_id = ? ORDER BY started_at DESC").all(clientId).map((r) => toRun(r as Row));
}

export function getRun(id: string): Run | null {
  const r = getDb().prepare("SELECT * FROM runs WHERE id = ?").get(id) as Row | undefined;
  return r ? toRun(r) : null;
}

const toCitation = (r: Row): Citation => ({ id: r.id, url: r.url, title: r.title, domain: r.domain, isOwned: bool(r.is_owned) });
const toMention = (r: Row): Mention => {
  const manual = nbool(r.manual_present);
  return {
    id: r.id,
    brand: r.brand,
    isClient: bool(r.is_client),
    autoPresent: bool(r.auto_present),
    matchedTerm: r.matched_term,
    ambiguous: bool(r.ambiguous),
    manualPresent: manual,
    manualNote: r.manual_note,
    present: manual ?? bool(r.auto_present),
  };
};

/** A check with everything needed to show it as evidence. */
export interface EvidenceCheck extends Check {
  promptId: string;
  promptText: string;
  promptVersion: number;
  clientId: string;
  runKind: Run["kind"];
  runMode: Mode;
  collectionMethod: string;
  runStartedAt: string;
  runBriefId: string | null;
}

function hydrateChecks(rows: Row[]): EvidenceCheck[] {
  if (rows.length === 0) return [];
  const db = getDb();
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => "?").join(",");
  const cits = db.prepare(`SELECT * FROM citations WHERE check_id IN (${marks})`).all(...ids) as Row[];
  const mens = db.prepare(`SELECT * FROM mentions WHERE check_id IN (${marks}) ORDER BY is_client DESC, brand`).all(...ids) as Row[];
  return rows.map((r) => ({
    id: r.id,
    runId: r.run_id,
    promptVersionId: r.prompt_version_id,
    status: r.status,
    answer: r.answer,
    error: r.error,
    attempt: r.attempt,
    attemptLog: json(r.attempt_log, []),
    model: r.model,
    completedAt: r.completed_at,
    citations: cits.filter((c) => c.check_id === r.id).map(toCitation),
    mentions: mens.filter((m) => m.check_id === r.id).map(toMention),
    promptId: r.prompt_id,
    promptText: r.prompt_text,
    promptVersion: r.prompt_version,
    clientId: r.client_id,
    runKind: r.run_kind,
    runMode: r.run_mode,
    collectionMethod: r.collection_method,
    runStartedAt: r.run_started_at,
    runBriefId: r.run_brief_id,
  }));
}

const CHECK_SELECT = `
  SELECT c.*, pv.prompt_id, pv.text AS prompt_text, pv.version AS prompt_version,
         r.client_id, r.kind AS run_kind, r.mode AS run_mode, r.collection_method, r.started_at AS run_started_at, r.brief_id AS run_brief_id
  FROM checks c
  JOIN prompt_versions pv ON pv.id = c.prompt_version_id
  JOIN runs r ON r.id = c.run_id`;

export function checksForRun(runId: string): EvidenceCheck[] {
  return hydrateChecks(getDb().prepare(`${CHECK_SELECT} WHERE c.run_id = ? ORDER BY pv.prompt_id`).all(runId) as Row[]);
}

export function checksForClient(clientId: string, opts: { runId?: string; kind?: Run["kind"] } = {}): EvidenceCheck[] {
  const where = ["r.client_id = ?"];
  const args: unknown[] = [clientId];
  if (opts.runId) {
    where.push("r.id = ?");
    args.push(opts.runId);
  }
  if (opts.kind) {
    where.push("r.kind = ?");
    args.push(opts.kind);
  }
  return hydrateChecks(getDb().prepare(`${CHECK_SELECT} WHERE ${where.join(" AND ")} ORDER BY r.started_at`).all(...args) as Row[]);
}

export function checksForPromptVersion(promptVersionId: string): EvidenceCheck[] {
  return hydrateChecks(getDb().prepare(`${CHECK_SELECT} WHERE c.prompt_version_id = ? ORDER BY r.started_at`).all(promptVersionId) as Row[]);
}

export function getCheck(id: string): EvidenceCheck | null {
  return hydrateChecks(getDb().prepare(`${CHECK_SELECT} WHERE c.id = ?`).all(id) as Row[])[0] ?? null;
}

export function setManualMention(mentionId: string, present: boolean | null, note: string | null) {
  getDb().prepare("UPDATE mentions SET manual_present = ?, manual_note = ? WHERE id = ?").run(present === null ? null : present ? 1 : 0, note, mentionId);
  return (getDb().prepare("SELECT check_id FROM mentions WHERE id = ?").get(mentionId) as Row).check_id as string;
}

/* --------------------------------------------------------------------- gaps */

/**
 * Re-derive gap links for one check: a gap exists when a tracked competitor is present
 * and the client is absent (using corrected mentions). Gaps left with no evidence and no brief are removed.
 */
export function syncGapsForCheck(checkId: string) {
  const db = getDb();
  const check = getCheck(checkId);
  if (!check) return;
  tx(() => {
    db.prepare("DELETE FROM gap_checks WHERE check_id = ?").run(checkId);
    if (check.status === "success") {
      const clientPresent = check.mentions.some((m) => m.isClient && m.present);
      if (!clientPresent) {
        for (const m of check.mentions.filter((x) => !x.isClient && x.present)) {
          db.prepare(
            "INSERT INTO gaps (id, client_id, prompt_version_id, competitor, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(client_id, prompt_version_id, competitor) DO NOTHING",
          ).run(newId("gap"), check.clientId, check.promptVersionId, m.brand, now());
          const gap = db
            .prepare("SELECT id FROM gaps WHERE client_id = ? AND prompt_version_id = ? AND competitor = ?")
            .get(check.clientId, check.promptVersionId, m.brand) as Row;
          db.prepare("INSERT OR IGNORE INTO gap_checks (gap_id, check_id) VALUES (?, ?)").run(gap.id, checkId);
        }
      }
    }
    db.prepare(
      "DELETE FROM gaps WHERE id NOT IN (SELECT gap_id FROM gap_checks) AND id NOT IN (SELECT gap_id FROM briefs)",
    ).run();
  });
}

export interface GapView {
  id: string;
  clientId: string;
  promptId: string;
  promptVersionId: string;
  promptVersion: number;
  promptText: string;
  service: string | null;
  intent: string | null;
  competitor: string;
  isRecommendation: boolean | null;
  actionable: boolean | null;
  overrideScore: number | null;
  overrideNote: string | null;
  checkIds: string[];
  gapChecks: number;
  comparableChecks: number;
  priority: PriorityResult;
  brief: { id: string; status: Brief["status"]; title: string } | null;
  createdAt: string;
}

function toGapView(r: Row, client: Client): GapView {
  const db = getDb();
  const checkIds = (
    db
      .prepare("SELECT gc.check_id FROM gap_checks gc JOIN checks c ON c.id = gc.check_id JOIN runs r ON r.id = c.run_id WHERE gc.gap_id = ? ORDER BY r.started_at")
      .all(r.id) as Row[]
  ).map((x) => x.check_id);
  const comparable = (
    db.prepare("SELECT COUNT(*) n FROM checks WHERE prompt_version_id = ? AND status = 'success'").get(r.prompt_version_id) as Row
  ).n;
  const brief = db.prepare("SELECT id, status, title FROM briefs WHERE gap_id = ? ORDER BY created_at DESC LIMIT 1").get(r.id) as Row | undefined;
  const isRecommendation = nbool(r.is_recommendation);
  const actionable = nbool(r.actionable);
  const priority = scoreGap(
    {
      servicePriority: servicePriorityFor(client, r.service),
      serviceName: r.service,
      gapChecks: checkIds.length,
      comparableChecks: comparable,
      actionable,
      isRecommendation,
      override: r.override_score === null ? null : { score: r.override_score, note: r.override_note ?? "" },
    },
    priorityRules(),
  );
  return {
    id: r.id,
    clientId: r.client_id,
    promptId: r.prompt_id,
    promptVersionId: r.prompt_version_id,
    promptVersion: r.version,
    promptText: r.text,
    service: r.service,
    intent: r.intent,
    competitor: r.competitor,
    isRecommendation,
    actionable,
    overrideScore: r.override_score,
    overrideNote: r.override_note,
    checkIds,
    gapChecks: checkIds.length,
    comparableChecks: comparable,
    priority,
    brief: brief ? { id: brief.id, status: brief.status, title: brief.title } : null,
    createdAt: r.created_at,
  };
}

const GAP_SELECT = `SELECT g.*, pv.prompt_id, pv.version, pv.text, p.service, p.intent
  FROM gaps g JOIN prompt_versions pv ON pv.id = g.prompt_version_id JOIN prompts p ON p.id = pv.prompt_id`;

/** Gaps for one client, highest priority first. */
export function listGaps(clientId: string): GapView[] {
  const client = getClient(clientId);
  if (!client) return [];
  return (getDb().prepare(`${GAP_SELECT} WHERE g.client_id = ?`).all(clientId) as Row[])
    .map((r) => toGapView(r, client))
    .sort((a, b) => b.priority.score - a.priority.score || b.gapChecks - a.gapChecks);
}

export function getGap(id: string): GapView | null {
  const r = getDb().prepare(`${GAP_SELECT} WHERE g.id = ?`).get(id) as Row | undefined;
  if (!r) return null;
  const client = getClient(r.client_id)!;
  return toGapView(r, client);
}

export function setGapAssessment(
  gapId: string,
  patch: { isRecommendation?: boolean | null; actionable?: boolean | null; override?: { score: number; note: string } | null },
) {
  const db = getDb();
  const enc = (v: boolean | null) => (v === null ? null : v ? 1 : 0);
  if (patch.isRecommendation !== undefined) db.prepare("UPDATE gaps SET is_recommendation = ? WHERE id = ?").run(enc(patch.isRecommendation), gapId);
  if (patch.actionable !== undefined) db.prepare("UPDATE gaps SET actionable = ? WHERE id = ?").run(enc(patch.actionable), gapId);
  if (patch.override !== undefined) {
    db.prepare("UPDATE gaps SET override_score = ?, override_note = ? WHERE id = ?").run(
      patch.override?.score ?? null,
      patch.override?.note ?? null,
      gapId,
    );
  }
}

/* ------------------------------------------------------------------- briefs */

const toBrief = (r: Row): Brief => ({
  id: r.id,
  clientId: r.client_id,
  gapId: r.gap_id,
  type: r.type,
  title: r.title,
  buyerQuestion: r.buyer_question,
  evidence: r.evidence,
  target: r.target,
  recommendedAction: r.recommended_action,
  deliverable: r.deliverable,
  effort: r.effort,
  draftMethod: r.draft_method,
  status: r.status,
  ownerType: r.owner_type,
  ownerName: r.owner_name,
  followupOwner: r.followup_owner,
  nextAction: r.next_action,
  waitingOnClient: bool(r.waiting_on_client),
  approvedAt: r.approved_at,
  handedOffAt: r.handed_off_at,
  shippedUrl: r.shipped_url,
  shippedAt: r.shipped_at,
  followupDue: r.followup_due,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listBriefs(clientId?: string): Brief[] {
  const rows = clientId
    ? getDb().prepare("SELECT * FROM briefs WHERE client_id = ? ORDER BY updated_at DESC").all(clientId)
    : getDb().prepare("SELECT * FROM briefs ORDER BY updated_at DESC").all();
  return rows.map((r) => toBrief(r as Row));
}

export function getBrief(id: string): Brief | null {
  const r = getDb().prepare("SELECT * FROM briefs WHERE id = ?").get(id) as Row | undefined;
  return r ? toBrief(r) : null;
}

export type BriefContent = Pick<Brief, "type" | "title" | "buyerQuestion" | "evidence" | "target" | "recommendedAction" | "deliverable" | "effort">;

export function insertBrief(input: BriefContent & { clientId: string; gapId: string; draftMethod: string; followupOwner: string; nextAction: string }): Brief {
  const id = newId("brf");
  const t = now();
  getDb()
    .prepare(
      `INSERT INTO briefs (id, client_id, gap_id, type, title, buyer_question, evidence, target, recommended_action, deliverable, effort,
        draft_method, status, followup_owner, next_action, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.clientId,
      input.gapId,
      input.type,
      input.title,
      input.buyerQuestion,
      input.evidence,
      input.target,
      input.recommendedAction,
      input.deliverable,
      input.effort,
      input.draftMethod,
      input.followupOwner,
      input.nextAction,
      t,
      t,
    );
  return getBrief(id)!;
}

export function updateBriefContent(id: string, c: BriefContent) {
  getDb()
    .prepare(
      `UPDATE briefs SET type = ?, title = ?, buyer_question = ?, evidence = ?, target = ?, recommended_action = ?, deliverable = ?, effort = ?, updated_at = ? WHERE id = ?`,
    )
    .run(c.type, c.title, c.buyerQuestion, c.evidence, c.target, c.recommendedAction, c.deliverable, c.effort, now(), id);
}

export function patchBrief(
  id: string,
  patch: Partial<{
    status: Brief["status"];
    ownerType: OwnerType | null;
    ownerName: string | null;
    followupOwner: string;
    nextAction: string;
    waitingOnClient: boolean;
    approvedAt: string | null;
    handedOffAt: string | null;
    shippedUrl: string | null;
    shippedAt: string | null;
    followupDue: string | null;
  }>,
) {
  const cols: Record<string, string> = {
    status: "status",
    ownerType: "owner_type",
    ownerName: "owner_name",
    followupOwner: "followup_owner",
    nextAction: "next_action",
    waitingOnClient: "waiting_on_client",
    approvedAt: "approved_at",
    handedOffAt: "handed_off_at",
    shippedUrl: "shipped_url",
    shippedAt: "shipped_at",
    followupDue: "followup_due",
  };
  const sets: string[] = [];
  const args: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    sets.push(`${cols[k]} = ?`);
    args.push(typeof v === "boolean" ? (v ? 1 : 0) : v);
  }
  sets.push("updated_at = ?");
  args.push(now(), id);
  getDb().prepare(`UPDATE briefs SET ${sets.join(", ")} WHERE id = ?`).run(...args);
}

export function addBriefNote(briefId: string, author: string, body: string, at = now()) {
  getDb().prepare("INSERT INTO brief_notes (id, brief_id, author, body, created_at) VALUES (?, ?, ?, ?, ?)").run(newId("note"), briefId, author, body, at);
}

export function listBriefNotes(briefId: string): BriefNote[] {
  return (getDb().prepare("SELECT * FROM brief_notes WHERE brief_id = ? ORDER BY created_at DESC").all(briefId) as Row[]).map((r) => ({
    id: r.id,
    briefId: r.brief_id,
    author: r.author,
    body: r.body,
    createdAt: r.created_at,
  }));
}

export function followupRunsForBrief(briefId: string): Run[] {
  return getDb().prepare("SELECT * FROM runs WHERE brief_id = ? ORDER BY started_at DESC").all(briefId).map((r) => toRun(r as Row));
}
