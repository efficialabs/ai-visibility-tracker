import { getDb, newId, now, tx } from "@/db";

/* ------------------------------------------------------------- key/value */

export function getSetting(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string | null) {
  if (value === null || value === "") {
    getDb().prepare("DELETE FROM app_settings WHERE key = ?").run(key);
    return;
  }
  getDb()
    .prepare("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .run(key, value, now());
}

/* ------------------------------------------------------------ API key */

export type KeySource = "env" | "settings" | null;

/** The environment variable wins over a key saved in Settings, so deployments can keep secrets out of the database. */
export function openRouterKey(): { key: string | null; source: KeySource } {
  const env = process.env.OPENROUTER_API_KEY?.trim();
  if (env) return { key: env, source: "env" };
  const saved = getSetting("openrouter_api_key");
  return saved ? { key: saved, source: "settings" } : { key: null, source: null };
}

export const maskKey = (key: string) => (key.length <= 8 ? "••••" : `${key.slice(0, 6)}…${key.slice(-4)}`);

/* ------------------------------------------------------- web search */

export const SEARCH_ENGINES = ["auto", "native", "exa", "parallel", "perplexity", "firecrawl"] as const;
export type SearchEngine = (typeof SEARCH_ENGINES)[number];

export interface SearchSettings {
  engine: SearchEngine;
  maxResults: number;
}

export function searchSettings(): SearchSettings {
  const engine = getSetting("web_search_engine") as SearchEngine | null;
  const max = Number(getSetting("web_search_max_results"));
  return {
    engine: engine && SEARCH_ENGINES.includes(engine) ? engine : "auto",
    maxResults: Number.isInteger(max) && max >= 1 && max <= 25 ? max : 5,
  };
}

/* ------------------------------------------------------------ models */

export interface AiModel {
  id: string;
  slug: string;
  label: string;
  enabled: boolean;
  defaultForChecks: boolean;
  createdAt: string;
}

type ModelRow = { id: string; slug: string; label: string; enabled: number; default_for_checks: number; created_at: string };
const toModel = (r: ModelRow): AiModel => ({
  id: r.id,
  slug: r.slug,
  label: r.label,
  enabled: !!r.enabled,
  defaultForChecks: !!r.default_for_checks,
  createdAt: r.created_at,
});

/** Out of the box: the model the OpenAI-only version used. Add more in Settings → Models. */
export const STARTER_MODELS = [{ slug: "openai/gpt-5.5", label: "GPT-5.5" }];

function ensureStarterModels() {
  if (getSetting("models_initialised")) return;
  tx(() => {
    const count = (getDb().prepare("SELECT COUNT(*) n FROM ai_models").get() as { n: number }).n;
    if (count === 0) for (const m of STARTER_MODELS) addModel({ slug: m.slug, label: m.label, defaultForChecks: true });
    setSetting("models_initialised", "1");
  });
}

export function listModels(opts: { enabledOnly?: boolean } = {}): AiModel[] {
  ensureStarterModels();
  const rows = getDb()
    .prepare(`SELECT * FROM ai_models ${opts.enabledOnly ? "WHERE enabled = 1" : ""} ORDER BY created_at, slug`)
    .all() as ModelRow[];
  return rows.map(toModel);
}

export function getModel(id: string): AiModel | null {
  const row = getDb().prepare("SELECT * FROM ai_models WHERE id = ?").get(id) as ModelRow | undefined;
  return row ? toModel(row) : null;
}

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]*\/[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;

export function addModel(input: { slug: string; label: string; defaultForChecks?: boolean }): AiModel {
  const slug = input.slug.trim();
  if (!SLUG_PATTERN.test(slug)) throw new Error(`"${slug}" is not an OpenRouter model id. Use the provider/model form, e.g. openai/gpt-5.5.`);
  if (getDb().prepare("SELECT 1 FROM ai_models WHERE slug = ?").get(slug)) throw new Error(`${slug} is already in the list.`);
  const id = newId("mdl");
  getDb()
    .prepare("INSERT INTO ai_models (id, slug, label, enabled, default_for_checks, created_at) VALUES (?, ?, ?, 1, ?, ?)")
    .run(id, slug, input.label.trim() || slug, input.defaultForChecks ? 1 : 0, now());
  return getModel(id)!;
}

export function updateModel(id: string, patch: Partial<Pick<AiModel, "label" | "enabled" | "defaultForChecks">>) {
  const m = getModel(id);
  if (!m) throw new Error("Model not found");
  const next = { ...m, ...patch };
  getDb()
    .prepare("UPDATE ai_models SET label = ?, enabled = ?, default_for_checks = ? WHERE id = ?")
    .run(next.label.trim() || m.slug, next.enabled ? 1 : 0, next.enabled && next.defaultForChecks ? 1 : 0, id);
  if (!next.enabled && generationModelSlug() === m.slug) setSetting("generation_model", null);
}

/** Past runs keep the model slug they were made with, so removing a model never changes history. */
export function removeModel(id: string) {
  const m = getModel(id);
  if (!m) throw new Error("Model not found");
  getDb().prepare("DELETE FROM ai_models WHERE id = ?").run(id);
  if (generationModelSlug() === m.slug) setSetting("generation_model", null);
}

/** Model for prompt suggestions and brief drafts: the chosen one if still enabled, else the first enabled model. */
export function generationModelSlug(): string | null {
  const enabled = listModels({ enabledOnly: true });
  const chosen = getSetting("generation_model");
  return enabled.find((m) => m.slug === chosen)?.slug ?? enabled[0]?.slug ?? null;
}

/** Models pre-ticked on the live run form. Falls back to the first enabled model. */
export function defaultCheckModels(): AiModel[] {
  const enabled = listModels({ enabledOnly: true });
  const defaults = enabled.filter((m) => m.defaultForChecks);
  return defaults.length ? defaults : enabled.slice(0, 1);
}
