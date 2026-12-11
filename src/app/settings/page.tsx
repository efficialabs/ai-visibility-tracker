import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SettingsTabs } from "@/components/SettingsTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { Empty, Flash, PageHead, Pill } from "@/components/ui";
import { requirePageUser } from "@/lib/auth/session";
import type { SP } from "@/lib/page-helpers";
import { formatDateTime, formatUsd } from "@/lib/format";
import { fetchBalance, fetchCatalogue, liveReady, type CatalogueModel, type OpenRouterBalance } from "@/lib/providers/openrouter";
import { generationModelSlug, listModels, maskKey, openRouterKey, SEARCH_ENGINES, searchSettings } from "@/lib/settings";
import { addModelAction, removeModelAction, saveProviderAction, testConnectionAction, updateModelAction } from "./actions";

export const metadata: Metadata = { title: "AI provider and models · Settings" };

const ENGINE_LABEL: Record<(typeof SEARCH_ENGINES)[number], string> = {
  auto: "Auto: the model's own search where it has one, otherwise Exa",
  native: "Native: the model vendor's own search only",
  exa: "Exa",
  parallel: "Parallel",
  perplexity: "Perplexity",
  firecrawl: "Firecrawl",
};

const price = (m: CatalogueModel | undefined) =>
  m && m.promptPrice !== null && m.completionPrice !== null ? `$${m.promptPrice.toFixed(2)} in · $${m.completionPrice.toFixed(2)} out per 1M tokens` : null;

export default async function ProviderSettings({ searchParams }: { searchParams: SP }) {
  const user = await requirePageUser();
  if (user.role !== "admin") redirect("/settings/account");
  const sp = await searchParams;
  const { key, source } = openRouterKey();
  const models = listModels();
  const search = searchSettings();
  const generation = generationModelSlug();
  const status = liveReady();

  let catalogue: CatalogueModel[] = [];
  let catalogueError: string | null = null;
  if (key) {
    try {
      catalogue = await fetchCatalogue();
    } catch (e) {
      catalogueError = e instanceof Error ? e.message : String(e);
    }
  }
  let balance: OpenRouterBalance | null = null;
  let balanceError: string | null = null;
  if (key) {
    try {
      balance = await fetchBalance();
    } catch (e) {
      balanceError = e instanceof Error ? e.message : String(e);
    }
  }
  const keyLow = balance !== null && balance.keyRemaining !== null && balance.keyRemaining < 0.5;
  const bySlug = new Map(catalogue.map((m) => [m.id, m]));
  const enabled = models.filter((m) => m.enabled);

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Settings"
        title="AI provider and models"
        intro="Live checks, prompt suggestions and brief drafts go through OpenRouter: one API key, many model vendors. Sample mode keeps working without any of this."
      />
      <SettingsTabs active="/settings" role={user.role} />

      <div className="stack--lg">
        <section className="grid grid--side">
          <form action={saveProviderAction} className="card stack">
            <input type="hidden" name="back" value="/settings" />
            <h2 className="section-title">OpenRouter connection</h2>
            <dl className="kv">
              <dt>Status</dt>
              <dd>{status.ready ? <Pill kind="live">Live ready</Pill> : <Pill kind="sample">Sample mode</Pill>}</dd>
              <dt>API key</dt>
              <dd>
                {key ? (
                  <>
                    <span className="mono">{maskKey(key)}</span>{" "}
                    <span className="muted">{source === "env" ? "from the OPENROUTER_API_KEY environment variable" : "saved in Settings"}</span>
                  </>
                ) : (
                  <span className="muted">Not set</span>
                )}
              </dd>
            </dl>
            <label className="field">
              <span>{key ? "Replace API key" : "API key"}</span>
              <input type="password" name="apiKey" placeholder="sk-or-v1-…" autoComplete="off" spellCheck={false} />
              <small>
                Create one at openrouter.ai/settings/keys. It is stored in the local database and never sent to the browser. Leave blank to keep the current key.
                {source === "env" && " The environment variable takes precedence over a saved key."}
              </small>
            </label>
            {source === "settings" && (
              <label className="check">
                <input type="checkbox" name="clearKey" /> Remove the saved key (switches to sample mode)
              </label>
            )}
            <label className="field">
              <span>Model for prompt suggestions and brief drafts</span>
              <select name="generationModel" defaultValue={generation ?? ""} disabled={enabled.length === 0}>
                {enabled.length === 0 && <option value="">Add a model first</option>}
                {enabled.map((m) => (
                  <option key={m.id} value={m.slug}>
                    {m.label} ({m.slug})
                  </option>
                ))}
              </select>
              <small>Drafting asks for structured JSON, so OpenRouter routes it only to providers that support structured outputs.</small>
            </label>
            <div className="grid grid--2">
              <label className="field">
                <span>Web search engine</span>
                <select name="engine" defaultValue={search.engine}>
                  {SEARCH_ENGINES.map((e) => (
                    <option key={e} value={e}>
                      {ENGINE_LABEL[e]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Search results per query</span>
                <input type="number" name="maxResults" min={1} max={25} defaultValue={search.maxResults} />
                <small>1–25. More results cost more and may add citations.</small>
              </label>
            </div>
            <p className="xsmall faint">
              Changing the search engine changes how answers are collected. Keep it fixed between a baseline and its follow-up so the comparison stays like-for-like.
            </p>
            <div>
              <SubmitButton arrow pendingLabel="Saving…">
                Save provider settings
              </SubmitButton>
            </div>
          </form>

          <aside className="stack">
            {key && (
              <div className="card card--warm stack--sm" data-testid="openrouter-balance">
                <span className="card__label">OpenRouter balance</span>
                {balanceError ? (
                  <p className="small error-text">{balanceError}</p>
                ) : balance ? (
                  <>
                    {balance.accountCredits !== null && balance.accountUsage !== null && (
                      <p className="small">
                        <strong>Account: {formatUsd(balance.accountCredits - balance.accountUsage)} left</strong>
                        <span className="muted"> of {formatUsd(balance.accountCredits)} bought</span>
                      </p>
                    )}
                    <p className={`small${keyLow ? " error-text" : ""}`}>
                      <strong>
                        This key: {balance.keyLimit === null ? "no spending limit" : `${formatUsd(balance.keyRemaining)} left of its ${formatUsd(balance.keyLimit)} limit`}
                      </strong>
                    </p>
                    <p className="xsmall muted">
                      Spent with this key: {formatUsd(balance.keyUsage)} in all
                      {balance.keyUsageToday !== null && `, ${formatUsd(balance.keyUsageToday)} today (UTC)`}.
                      {balance.keyExpiresAt && ` Key expires ${formatDateTime(balance.keyExpiresAt)}.`}
                    </p>
                    {keyLow && (
                      <p className="xsmall error-text">
                        Checks stop with &ldquo;402 requires more credits&rdquo; once the key&rsquo;s limit runs out, even with money left on the account. Raise the limit at openrouter.ai/settings/keys.
                      </p>
                    )}
                  </>
                ) : null}
              </div>
            )}
            <form action={testConnectionAction} className="card card--warm stack">
              <span className="card__label">Check the key</span>
              <p className="small muted">Asks OpenRouter for the models this key can use. No tokens are spent.</p>
              <div>
                <SubmitButton variant="ghost" size="sm" disabled={!key} pendingLabel="Checking…">
                  Test connection
                </SubmitButton>
              </div>
              {catalogueError && <p className="small error-text">{catalogueError}</p>}
            </form>
            <div className="card card--warm stack--sm">
              <span className="card__label">How models are used</span>
              <p className="small muted">
                A live run asks each ticked model every approved prompt and saves one run per model, so you can compare how different AI assistants answer the same buyer question.
              </p>
              <p className="small muted">A live follow-up asks the same model as the baseline unless you pick another, and the comparison flags a model change.</p>
            </div>
          </aside>
        </section>

        <section className="stack">
          <div className="row row--between">
            <h2 className="section-title">Models</h2>
            <span className="small muted">
              {enabled.length} enabled · {models.filter((m) => m.enabled && m.defaultForChecks).length} ticked by default on live runs
            </span>
          </div>
          {models.length === 0 ? (
            <Empty>No models yet. Add one below.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table" data-testid="models">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Status</th>
                    <th>Default for live runs</th>
                    <th>Price</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {models.map((m) => {
                    const cat = bySlug.get(m.slug);
                    return (
                      <tr key={m.id} className="model-row" data-testid="model-row">
                        <td>
                          <form action={updateModelAction} className="inline-form">
                            <input type="hidden" name="back" value="/settings" />
                            <input type="hidden" name="modelId" value={m.id} />
                            <input type="hidden" name="op" value="rename" />
                            <input type="text" name="label" defaultValue={m.label} className="input--sm" aria-label={`Label for ${m.slug}`} style={{ width: 180 }} />
                            <SubmitButton variant="ghost" size="sm" pendingLabel="…">
                              Rename
                            </SubmitButton>
                          </form>
                          <div className="xsmall muted mono" style={{ marginTop: 4 }}>
                            {m.slug}
                            {m.slug === generation && " · drafts"}
                            {catalogue.length > 0 && !cat && <span className="error-text"> · not found on OpenRouter</span>}
                          </div>
                        </td>
                        <td>
                          <form action={updateModelAction}>
                            <input type="hidden" name="back" value="/settings" />
                            <input type="hidden" name="modelId" value={m.id} />
                            <input type="hidden" name="op" value={m.enabled ? "disable" : "enable"} />
                            <span className="inline-form">
                              {m.enabled ? <Pill kind="completed">Enabled</Pill> : <Pill kind="draft">Disabled</Pill>}
                              <SubmitButton variant="ghost" size="sm" pendingLabel="…">
                                {m.enabled ? "Disable" : "Enable"}
                              </SubmitButton>
                            </span>
                          </form>
                        </td>
                        <td>
                          <form action={updateModelAction}>
                            <input type="hidden" name="back" value="/settings" />
                            <input type="hidden" name="modelId" value={m.id} />
                            <input type="hidden" name="op" value={m.defaultForChecks ? "default_off" : "default_on"} />
                            <span className="inline-form">
                              <span className="small">{m.defaultForChecks && m.enabled ? "Yes" : "No"}</span>
                              <SubmitButton variant="ghost" size="sm" disabled={!m.enabled} pendingLabel="…">
                                {m.defaultForChecks ? "Untick" : "Tick by default"}
                              </SubmitButton>
                            </span>
                          </form>
                        </td>
                        <td className="xsmall muted">{price(cat) ?? "—"}</td>
                        <td>
                          <form action={removeModelAction}>
                            <input type="hidden" name="back" value="/settings" />
                            <input type="hidden" name="modelId" value={m.id} />
                            <SubmitButton variant="ghost" size="sm" pendingLabel="Removing…">
                              Remove
                            </SubmitButton>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <form action={addModelAction} className="card card--warm stack">
            <input type="hidden" name="back" value="/settings" />
            <h3 className="section-title">Add a model</h3>
            <div className="grid grid--2">
              <label className="field">
                <span>OpenRouter model id</span>
                <input type="text" name="slug" list="openrouter-models" placeholder="provider/model, e.g. anthropic/… or google/…" required spellCheck={false} />
                <small>
                  {catalogue.length
                    ? `Start typing to search ${catalogue.length} models available to your key.`
                    : "Copy the id from openrouter.ai/models. With a key saved, this field suggests ids and checks them."}
                </small>
              </label>
              <label className="field">
                <span>Label (optional)</span>
                <input type="text" name="label" placeholder="Shown on runs and settings" maxLength={60} />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="defaultForChecks" defaultChecked /> Tick this model by default on live runs
            </label>
            <div>
              <SubmitButton arrow pendingLabel="Adding…">
                Add model
              </SubmitButton>
            </div>
            {catalogue.length > 0 && (
              <datalist id="openrouter-models">
                {catalogue.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </datalist>
            )}
          </form>
        </section>
      </div>
    </>
  );
}
