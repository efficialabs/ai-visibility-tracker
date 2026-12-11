import { addPromptAction, approvePromptAction, editPromptAction, generatePromptsAction, setPromptStatusAction } from "@/app/actions";
import { ClientTabs } from "@/components/ClientTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { Empty, Flash, PageHead, Pill } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { loadClient, type SP } from "@/lib/page-helpers";
import { liveReady } from "@/lib/providers/openrouter";
import { listPrompts } from "@/lib/repo";
import type { Client, Prompt } from "@/lib/types";

const INTENTS = ["shortlisting", "comparison", "constraint"];

function TagFields({ client, prompt }: { client: Client; prompt?: Prompt }) {
  return (
    <div className="grid grid--2">
      <label className="field">
        <span>Service</span>
        <select name="service" defaultValue={prompt?.service ?? ""} className="input--sm">
          <option value="">Untagged</option>
          {client.services.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name} ({s.priority})
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Intent</span>
        <select name="intent" defaultValue={prompt?.intent ?? ""} className="input--sm">
          <option value="">Untagged</option>
          {INTENTS.map((i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export default async function Prompts({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const client = await loadClient(params);
  const sp = await searchParams;
  const back = `/clients/${client.slug}/prompts`;
  const live = liveReady().ready;
  const suggested = listPrompts(client.id, "suggested");
  const approved = listPrompts(client.id, "approved");
  const archived = listPrompts(client.id, "archived");

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Buyer prompts"
        title="High-intent questions"
        intro="Generate questions from the playbook and an intake note or sales objection, edit them, and approve the ones worth tracking. Editing a prompt that has been run creates a new version; earlier answers keep their original wording."
      />
      <ClientTabs slug={client.slug} active="prompts" />

      <div className="grid grid--side">
        <div className="stack--lg">
          <section className="stack" aria-labelledby="review">
            <div className="row row--between">
              <h2 id="review" className="section-title">
                Suggestions to review ({suggested.length})
              </h2>
            </div>
            {suggested.length === 0 ? (
              <Empty>No suggestions waiting. Use the generator to create some.</Empty>
            ) : (
              suggested.map((p) => (
                <div key={p.id} className="card" data-testid="suggestion">
                  <form action={approvePromptAction} className="stack">
                    <input type="hidden" name="promptId" value={p.id} />
                    <input type="hidden" name="back" value={back} />
                    {p.sourceNote && <p className="xsmall faint">From note: “{p.sourceNote}”</p>}
                    <label className="field">
                      <span>Question</span>
                      <textarea name="text" defaultValue={p.current.text} rows={2} style={{ minHeight: 72 }} />
                    </label>
                    <TagFields client={client} prompt={p} />
                    <div className="row">
                      <SubmitButton size="sm">Approve</SubmitButton>
                    </div>
                  </form>
                  <form action={setPromptStatusAction}>
                    <input type="hidden" name="promptId" value={p.id} />
                    <input type="hidden" name="status" value="archived" />
                    <input type="hidden" name="back" value={back} />
                    <SubmitButton size="sm" variant="ghost">
                      Discard
                    </SubmitButton>
                  </form>
                </div>
              ))
            )}
          </section>

          <section className="stack" aria-labelledby="approved">
            <h2 id="approved" className="section-title">
              Approved set ({approved.length})
            </h2>
            {approved.map((p) => (
              <div key={p.id} className="card" data-testid="approved-prompt">
                <div className="row row--between">
                  <div className="row">
                    <Pill kind="approved">v{p.current.version}</Pill>
                    {p.service && <span className="xsmall muted">{p.service}</span>}
                    {p.intent && <span className="xsmall muted">· {p.intent}</span>}
                  </div>
                  <span className="xsmall faint">{p.checkCount} checks run</span>
                </div>
                <p className="prompt-text">{p.current.text}</p>
                <details className="disclosure">
                  <summary>Edit{p.checkCount > 0 ? " (creates a new version)" : ""}</summary>
                  <form action={editPromptAction} className="stack">
                    <input type="hidden" name="promptId" value={p.id} />
                    <input type="hidden" name="back" value={back} />
                    <textarea name="text" defaultValue={p.current.text} rows={2} style={{ minHeight: 72 }} />
                    <TagFields client={client} prompt={p} />
                    <div className="row">
                      <SubmitButton size="sm">Save</SubmitButton>
                    </div>
                  </form>
                  <form action={setPromptStatusAction} style={{ marginTop: 8 }}>
                    <input type="hidden" name="promptId" value={p.id} />
                    <input type="hidden" name="status" value="archived" />
                    <input type="hidden" name="back" value={back} />
                    <SubmitButton size="sm" variant="ghost">
                      Remove from approved set
                    </SubmitButton>
                  </form>
                </details>
                {p.versions.length > 1 && (
                  <details className="disclosure">
                    <summary>Version history ({p.versions.length})</summary>
                    <ol className="timeline">
                      {[...p.versions].reverse().map((v) => (
                        <li key={v.id}>
                          <span className="xsmall faint">
                            v{v.version} · {formatDate(v.createdAt)}
                          </span>
                          <span className="small">{v.text}</span>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </div>
            ))}
          </section>

          {archived.length > 0 && (
            <details className="disclosure">
              <summary>Archived ({archived.length})</summary>
              <div className="stack">
                {archived.map((p) => (
                  <form key={p.id} action={setPromptStatusAction} className="row row--between card card--warm">
                    <span className="small">{p.current.text}</span>
                    <input type="hidden" name="promptId" value={p.id} />
                    <input type="hidden" name="status" value="approved" />
                    <input type="hidden" name="back" value={back} />
                    <SubmitButton size="sm" variant="ghost">
                      Restore
                    </SubmitButton>
                  </form>
                ))}
              </div>
            </details>
          )}
        </div>

        <aside className="stack">
          <form action={generatePromptsAction} className="card card--warm stack">
            <span className="card__label">Prompt generator</span>
            <input type="hidden" name="clientId" value={client.id} />
            <label className="field">
              <span>Service</span>
              <select name="service" className="input--sm">
                {client.services.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Intake note or sales objection (optional)</span>
              <textarea name="note" placeholder="e.g. Prospects say they're about to start hiring in Ireland and don't know if we cover it." />
            </label>
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
              <span>Generate with</span>
              <div className="chips">
                <label className="chip">
                  <input type="radio" name="mode" value="sample" defaultChecked={!live} />
                  <span>Editable templates</span>
                </label>
                <label className="chip">
                  <input type="radio" name="mode" value="live" defaultChecked={live} disabled={!live} />
                  <span>AI-assisted{live ? "" : " (needs OpenRouter)"}</span>
                </label>
              </div>
            </fieldset>
            <SubmitButton arrow block pendingLabel="Generating…">
              Generate suggestions
            </SubmitButton>
          </form>

          <form action={addPromptAction} className="card stack">
            <span className="card__label">Add your own</span>
            <input type="hidden" name="clientId" value={client.id} />
            <input type="hidden" name="back" value={back} />
            <textarea name="text" placeholder="Write the question exactly as a buyer would ask it" required />
            <TagFields client={client} />
            <SubmitButton size="sm">Add to approved set</SubmitButton>
          </form>
        </aside>
      </div>
    </>
  );
}
