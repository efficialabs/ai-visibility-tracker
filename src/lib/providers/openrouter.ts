import OpenAI from "openai";
import { generationModelSlug, openRouterKey, searchSettings } from "../settings";
import type { ProviderRequest, ProviderResult } from "./types";

/**
 * Live provider: OpenRouter (https://openrouter.ai), one API key for many model vendors.
 * OpenRouter's Responses API is OpenAI-compatible, so the official `openai` SDK is pointed at it.
 * Web search uses OpenRouter's `openrouter:web_search` server tool, which works for every model:
 * native search where the vendor has it, otherwise OpenRouter's search engine.
 */
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

/**
 * Output caps. Without one, OpenRouter reserves the model's full maximum output (64k+ tokens on
 * Claude and Gemini) against the key's spending limit before the request runs, and refuses it with
 * HTTP 402 when the key's remaining limit can't cover that reservation, even though the answer
 * itself would cost cents.
 */
const CHECK_MAX_OUTPUT_TOKENS = 4096;
const GENERATION_MAX_OUTPUT_TOKENS = 8192;

export const hasLiveCredentials = () => Boolean(openRouterKey().key);

/** Live mode needs a key and at least one enabled model to send prompts to. */
export function liveReady(): { ready: boolean; reason: string | null } {
  if (!hasLiveCredentials()) return { ready: false, reason: "Add an OpenRouter API key in Settings → AI provider." };
  if (!generationModelSlug()) return { ready: false, reason: "Enable at least one model in Settings → AI provider." };
  return { ready: true, reason: null };
}

let cached: { key: string; client: OpenAI } | null = null;
export function openrouter(): OpenAI {
  const { key } = openRouterKey();
  if (!key) throw new Error("No OpenRouter API key. An admin can add one in Settings → AI provider.");
  if (cached?.key !== key) {
    cached = {
      key,
      client: new OpenAI({
        apiKey: key,
        baseURL: OPENROUTER_BASE_URL,
        timeout: 120_000,
        maxRetries: 1,
        defaultHeaders: { "X-Title": "AI Visibility Tracker" },
      }),
    };
  }
  return cached.client;
}

/** The model used for prompt suggestions and brief drafts. */
export function generationModel(): string {
  const slug = generationModelSlug();
  if (!slug) throw new Error("No model is enabled. An admin can add one in Settings → AI provider.");
  return slug;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Citations from Responses API output. Accepts OpenAI's flat shape and the Chat Completions `url_citation` object. */
export function extractCitations(response: any): { url: string; title: string | null }[] {
  const seen = new Map<string, string | null>();
  for (const item of response?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const part of item.content ?? []) {
      for (const a of part?.annotations ?? []) {
        if (a?.type !== "url_citation") continue;
        const url = a.url ?? a.url_citation?.url;
        const title = a.title ?? a.url_citation?.title ?? null;
        if (url && !seen.has(url)) seen.set(url, title);
      }
    }
  }
  return [...seen].map(([url, title]) => ({ url, title }));
}

/** Text from a Responses API result. OpenRouter may omit the SDK's `output_text` convenience field. */
export function outputText(response: any): string {
  if (typeof response?.output_text === "string" && response.output_text.trim()) return response.output_text;
  const parts: string[] = [];
  for (const item of response?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const part of item.content ?? []) if (part?.type === "output_text" && part.text) parts.push(part.text);
  }
  return parts.join("\n");
}

export function webSearchTool() {
  const s = searchSettings();
  return {
    type: "openrouter:web_search",
    parameters: { max_results: s.maxResults, ...(s.engine === "auto" ? {} : { engine: s.engine }) },
  };
}

/** One buyer question → one model on OpenRouter, with web search. The prompt is sent verbatim. */
export async function runLiveCheck(req: ProviderRequest & { model: string }): Promise<ProviderResult> {
  const model = req.model;
  try {
    const response: any = await openrouter().responses.create({
      model,
      tools: [webSearchTool() as any],
      input: req.promptText,
      max_output_tokens: CHECK_MAX_OUTPUT_TOKENS,
    });
    const costUsd = responseCost(response);
    const answer = outputText(response).trim();
    if (!answer) return { ok: false, model, costUsd, error: "The provider returned no answer text." };
    // Keep the slug that was asked for: OpenRouter may report a dated variant, which would break like-for-like comparisons.
    return { ok: true, model, answer, citations: extractCitations(response), costUsd };
  } catch (err) {
    return { ok: false, model, error: `OpenRouter request failed (${model}): ${explainError(err)}` };
  }
}

/** USD charged for one response, as OpenRouter reports it in `usage.cost`. */
export function responseCost(response: any): number | null {
  const cost = Number(response?.usage?.cost);
  return Number.isFinite(cost) ? cost : null;
}

/** Turn OpenRouter's 402 into something actionable: it is usually the key's own limit, not the account balance. */
function explainError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  if (status === 402 || /^402\b/.test(message)) {
    const hint = /key'?s total limit|afford/i.test(message)
      ? "This API key's spending limit is used up. Raise or remove the limit on the key at openrouter.ai/settings/keys (the account balance is separate), then retry."
      : "OpenRouter says there are not enough credits. Add credits at openrouter.ai/settings/credits, then retry.";
    return `${hint} (OpenRouter: ${message.replace(/https:\/\/openrouter\.ai\/\S+/g, "openrouter.ai").trim()})`;
  }
  return message;
}

/** Structured JSON from the generation model (prompt suggestions, brief drafts). */
export async function generateJson<T>(opts: { name: string; schema: Record<string, unknown>; system: string; user: unknown }): Promise<{ data: T; model: string }> {
  const model = generationModel();
  const response: any = await openrouter().responses.create({
    model,
    input: [
      { role: "system", content: opts.system },
      { role: "user", content: JSON.stringify(opts.user) },
    ],
    text: { format: { type: "json_schema", name: opts.name, strict: true, schema: opts.schema } },
    max_output_tokens: GENERATION_MAX_OUTPUT_TOKENS,
    // Route only to providers that honour structured output.
    provider: { require_parameters: true },
  } as any);
  const text = outputText(response);
  try {
    return { data: JSON.parse(text) as T, model };
  } catch {
    throw new Error(`${model} did not return valid JSON. Try again, or pick another generation model in Settings.`);
  }
}

/* --------------------------------------------------- balance */

export interface OpenRouterBalance {
  /** Account: credits bought and spent, USD. Null when the key may not read them. */
  accountCredits: number | null;
  accountUsage: number | null;
  /** This key: its own spending limit (null = no limit), what it has spent and what is left. */
  keyLimit: number | null;
  keyUsage: number;
  keyUsageToday: number | null;
  keyRemaining: number | null;
  keyExpiresAt: string | null;
}

/** What is left to spend: the account balance and this key's own limit. No tokens are spent. */
export async function fetchBalance(): Promise<OpenRouterBalance> {
  const { key } = openRouterKey();
  if (!key) throw new Error("Add an OpenRouter API key first.");
  const get = (path: string) => fetch(`${OPENROUTER_BASE_URL}${path}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" });
  const [keyRes, creditsRes] = await Promise.all([get("/key"), get("/credits")]);
  if (keyRes.status === 401 || keyRes.status === 403) throw new Error("OpenRouter rejected the API key.");
  if (!keyRes.ok) throw new Error(`OpenRouter returned HTTP ${keyRes.status} for the key.`);
  const k = ((await keyRes.json()) as { data?: any }).data ?? {};
  const c = creditsRes.ok ? (((await creditsRes.json()) as { data?: any }).data ?? {}) : {};
  const num = (v: unknown) => (v === undefined || v === null || Number.isNaN(Number(v)) ? null : Number(v));
  return {
    accountCredits: num(c.total_credits),
    accountUsage: num(c.total_usage),
    keyLimit: num(k.limit),
    keyUsage: num(k.usage) ?? 0,
    keyUsageToday: num(k.usage_daily),
    keyRemaining: num(k.limit_remaining),
    keyExpiresAt: typeof k.expires_at === "string" ? k.expires_at : null,
  };
}

/* --------------------------------------------------- model catalogue */

export interface CatalogueModel {
  id: string;
  name: string;
  contextLength: number | null;
  /** USD per million tokens. */
  promptPrice: number | null;
  completionPrice: number | null;
  structuredOutputs: boolean;
}

let catalogue: { at: number; key: string; models: CatalogueModel[] } | null = null;

/** OpenRouter's model list, cached for an hour. Used to validate ids and to suggest models in Settings. */
export async function fetchCatalogue(opts: { force?: boolean } = {}): Promise<CatalogueModel[]> {
  const { key } = openRouterKey();
  if (!key) throw new Error("Add an OpenRouter API key first.");
  if (!opts.force && catalogue && catalogue.key === key && Date.now() - catalogue.at < 3_600_000) return catalogue.models;
  const res = await fetch(`${OPENROUTER_BASE_URL}/models`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" });
  if (res.status === 401 || res.status === 403) throw new Error("OpenRouter rejected the API key.");
  if (!res.ok) throw new Error(`OpenRouter returned HTTP ${res.status} for the model list.`);
  const body = (await res.json()) as { data?: any[] };
  const perMillion = (v: unknown) => (v === undefined || v === null || Number.isNaN(Number(v)) ? null : Number(v) * 1_000_000);
  const models = (body.data ?? [])
    .filter((m) => typeof m?.id === "string")
    .map((m) => ({
      id: m.id as string,
      name: (m.name as string) ?? m.id,
      contextLength: typeof m.context_length === "number" ? m.context_length : null,
      promptPrice: perMillion(m.pricing?.prompt),
      completionPrice: perMillion(m.pricing?.completion),
      structuredOutputs: Array.isArray(m.supported_parameters) && m.supported_parameters.includes("structured_outputs"),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  catalogue = { at: Date.now(), key, models };
  return models;
}

export function cachedCatalogue(): CatalogueModel[] | null {
  const { key } = openRouterKey();
  return catalogue && catalogue.key === key ? catalogue.models : null;
}
