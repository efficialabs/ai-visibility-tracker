import { getDb, newId, now, tx } from "@/db";
import { hostOf, isOwnedDomain, matchBrands, type BrandSpec } from "./matching";
import { runLiveCheck, hasLiveCredentials } from "./providers/openrouter";
import { runSampleCheck, SAMPLE_MODEL } from "./providers/sample";
import type { Phase, ProviderResult } from "./providers/types";
import { defaultCheckModels } from "./settings";
import { getCheck, getClient, getPromptVersion, getRun, listPrompts, syncGapsForCheck } from "./repo";
import { workflowRules } from "./rules";
import { COLLECTION_METHOD, type Client, type Mode, type Run } from "./types";

export function brandSpecs(client: Client): BrandSpec[] {
  return [
    { brand: client.name, isClient: true, terms: [client.name, ...client.aliases] },
    ...client.competitors.map((c) => ({ brand: c.name, isClient: false, terms: [c.name, ...c.aliases] })),
  ];
}

interface StartRunOptions {
  clientId: string;
  mode: Mode;
  kind?: Run["kind"];
  briefId?: string | null;
  promptVersionIds?: string[];
  phase?: Phase;
  /** Backdate a seeded run (ISO string). */
  at?: string;
  /** Live mode: the OpenRouter model id to ask. Defaults to the first default check model. */
  model?: string;
  /** Checks asked at once in this run. Defaults to 3 live, 8 sample; lower it when several runs go in parallel. */
  concurrency?: number;
}

/** Run every approved prompt (or the given versions) once and save each answer. */
export async function executeRun(opts: StartRunOptions): Promise<Run> {
  const client = getClient(opts.clientId);
  if (!client) throw new Error("Client not found");
  if (opts.mode === "live" && !hasLiveCredentials()) throw new Error("Live mode needs an OpenRouter API key. An admin can add one in Settings → AI provider.");
  const model = opts.mode === "live" ? (opts.model ?? defaultCheckModels()[0]?.slug) : SAMPLE_MODEL;
  if (!model) throw new Error("No model is enabled for live checks. An admin can add one in Settings → AI provider.");
  const versionIds = opts.promptVersionIds ?? listPrompts(client.id, "approved").map((p) => p.current.id);
  if (versionIds.length === 0) throw new Error("This client has no approved prompts to run.");

  const runId = newId("run");
  const startedAt = opts.at ?? now();
  const db = getDb();
  const checkIds: string[] = [];
  tx(() => {
    db.prepare(
      "INSERT INTO runs (id, client_id, kind, mode, collection_method, model, status, brief_id, started_at) VALUES (?, ?, ?, ?, ?, ?, 'running', ?, ?)",
    ).run(
      runId,
      client.id,
      opts.kind ?? "baseline",
      opts.mode,
      COLLECTION_METHOD[opts.mode],
      model,
      opts.briefId ?? null,
      startedAt,
    );
    for (const pvId of versionIds) {
      const id = newId("chk");
      checkIds.push(id);
      db.prepare("INSERT INTO checks (id, run_id, prompt_version_id, status, attempt) VALUES (?, ?, ?, 'pending', 0)").run(id, runId, pvId);
    }
  });

  const phase: Phase = opts.phase ?? (opts.kind === "followup" ? "followup" : "baseline");
  await runWithConcurrency(checkIds, opts.concurrency ?? (opts.mode === "live" ? 3 : 8), (id) => performCheck(id, { phase, at: opts.at }));
  return finalizeRun(runId, opts.at);
}

/** Retry only the failed checks of a run. Successful answers are left as they are. */
export async function retryFailedChecks(runId: string): Promise<Run> {
  const run = getRun(runId);
  if (!run) throw new Error("Run not found");
  if (run.mode === "live" && !hasLiveCredentials()) throw new Error("Live retries need an OpenRouter API key. An admin can add one in Settings → AI provider.");
  const failed = getDb().prepare("SELECT id FROM checks WHERE run_id = ? AND status = 'failed'").all(runId) as { id: string }[];
  const phase: Phase = run.kind === "followup" ? "followup" : "baseline";
  await runWithConcurrency(
    failed.map((f) => f.id),
    3,
    (id) => performCheck(id, { phase }),
  );
  return finalizeRun(runId);
}

async function runWithConcurrency<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}

async function performCheck(checkId: string, opts: { phase: Phase; at?: string }) {
  const check = getCheck(checkId)!;
  const run = getRun(check.runId)!;
  const client = getClient(run.clientId)!;
  const pv = getPromptVersion(check.promptVersionId)!;
  const attempt = check.attempt + 1;
  const request = { clientSlug: client.slug, promptText: pv.text, fixtureKey: pv.fixtureKey, phase: opts.phase, attempt };
  // A retry asks the same model the run started with, so one run never mixes models.
  const result: ProviderResult = run.mode === "live" ? await runLiveCheck({ ...request, model: run.model }) : await runSampleCheck(request);
  saveCheckResult(checkId, client, result, attempt, opts.at);
}

export function saveCheckResult(checkId: string, client: Client, result: ProviderResult, attempt: number, at = now()) {
  const db = getDb();
  const check = getCheck(checkId)!;
  const cost = result.costUsd ?? null;
  const log = [...check.attemptLog, { attempt, at, status: result.ok ? "success" : "failed", ...(result.ok ? {} : { error: result.error }) }];
  tx(() => {
    if (!result.ok) {
      db.prepare(
        "UPDATE checks SET status = 'failed', error = ?, attempt = ?, attempt_log = ?, model = ?, cost_usd = CASE WHEN ? IS NULL THEN cost_usd ELSE COALESCE(cost_usd, 0) + ? END, completed_at = ? WHERE id = ?",
      ).run(
        result.error,
        attempt,
        JSON.stringify(log),
        result.model,
        cost,
        cost,
        at,
        checkId,
      );
      return;
    }
    db.prepare(
      "UPDATE checks SET status = 'success', answer = ?, error = NULL, attempt = ?, attempt_log = ?, model = ?, cost_usd = CASE WHEN ? IS NULL THEN cost_usd ELSE COALESCE(cost_usd, 0) + ? END, completed_at = ? WHERE id = ?",
    ).run(result.answer, attempt, JSON.stringify(log), result.model, cost, cost, at, checkId);
    db.prepare("DELETE FROM citations WHERE check_id = ?").run(checkId);
    db.prepare("DELETE FROM mentions WHERE check_id = ?").run(checkId);
    for (const c of result.citations) {
      db.prepare("INSERT INTO citations (id, check_id, url, title, domain, is_owned) VALUES (?, ?, ?, ?, ?, ?)").run(
        newId("cit"),
        checkId,
        c.url,
        c.title,
        hostOf(c.url),
        isOwnedDomain(c.url, client.domains) ? 1 : 0,
      );
    }
    for (const m of matchBrands(result.answer, brandSpecs(client), workflowRules().ambiguousAliasMaxLength)) {
      db.prepare(
        "INSERT INTO mentions (id, check_id, brand, is_client, auto_present, matched_term, ambiguous) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(newId("men"), checkId, m.brand, m.isClient ? 1 : 0, m.present ? 1 : 0, m.matchedTerm, m.ambiguous ? 1 : 0);
    }
  });
  syncGapsForCheck(checkId);
}

function finalizeRun(runId: string, at?: string): Run {
  const db = getDb();
  const counts = db.prepare("SELECT status, COUNT(*) n FROM checks WHERE run_id = ? GROUP BY status").all(runId) as { status: string; n: number }[];
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const total = counts.reduce((sum, c) => sum + c.n, 0);
  const status = n("success") === total ? "completed" : n("success") === 0 ? "failed" : "partial";
  db.prepare("UPDATE runs SET status = ?, finished_at = ? WHERE id = ?").run(status, at ?? now(), runId);
  return getRun(runId)!;
}

/** Total OpenRouter spend for a run's checks; null when nothing was charged (sample runs, or runs before cost tracking). */
export function runCost(runId: string): number | null {
  const row = getDb().prepare("SELECT SUM(cost_usd) total, COUNT(cost_usd) n FROM checks WHERE run_id = ?").get(runId) as { total: number | null; n: number };
  return row.n > 0 ? (row.total ?? 0) : null;
}

export function runCounts(runId: string) {
  const rows = getDb().prepare("SELECT status, COUNT(*) n FROM checks WHERE run_id = ? GROUP BY status").all(runId) as { status: string; n: number }[];
  const get = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
  return { success: get("success"), failed: get("failed"), pending: get("pending"), total: rows.reduce((a, r) => a + r.n, 0) };
}
