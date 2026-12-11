import Link from "next/link";
import { notFound } from "next/navigation";
import { approveBriefAction, followupAction, handoffAction, saveBriefAction, shipAction, statusUpdateAction } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, LinkButton, ModeBadge, PageHead, Pill, Steps } from "@/components/ui";
import { briefMarkdown } from "@/lib/export/markdown";
import { formatDate, formatDateTime, isoDate, pct } from "@/lib/format";
import type { SP } from "@/lib/page-helpers";
import { liveReady } from "@/lib/providers/openrouter";
import { followupRunsForBrief, getBrief, getClient, getGap, listBriefNotes } from "@/lib/repo";
import { BRIEF_TYPE_LABEL, OWNER_TYPE_LABEL, type OwnerType } from "@/lib/types";
import { listModels } from "@/lib/settings";
import { baselineLiveModel, compareBrief, previewRoute } from "@/lib/workflow";

const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata" }).format(new Date());

export default async function BriefPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const brief = getBrief(id);
  if (!brief) notFound();
  const client = getClient(brief.clientId)!;
  const gap = getGap(brief.gapId)!;
  const notes = listBriefNotes(brief.id);
  const live = liveReady().ready;
  const models = listModels({ enabledOnly: true });
  const baselineModel = baselineLiveModel(brief.id);
  const editable = brief.status !== "shipped";
  const people = [...new Set([client.strategistName, client.accountManagerName, client.executionOwnerName])];

  // Route preview: from the query string if the operator is previewing a change, else the playbook default.
  const override =
    sp.ownerType === "agency" || sp.ownerType === "in_house" ? { ownerType: sp.ownerType as OwnerType, ownerName: sp.ownerName?.trim() || client.executionOwnerName } : undefined;
  const route = previewRoute(brief.id, override);
  const ownerChanged = brief.status === "with_owner" && (brief.ownerName !== route.ownerName || brief.ownerType !== route.ownerType);
  const comparison = compareBrief(brief.id);
  const followups = followupRunsForBrief(brief.id);

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow={`${client.name} · ${BRIEF_TYPE_LABEL[brief.type]}`}
        title={brief.title}
        actions={
          <>
            <LinkButton href={`/api/briefs/${brief.id}/markdown`} variant="ghost" size="sm" download>
              Export Markdown
            </LinkButton>
            <LinkButton href={`/clients/${client.slug}/briefs`} variant="ghost" size="sm">
              All briefs
            </LinkButton>
          </>
        }
      />
      <div className="stack" style={{ marginBottom: 32 }}>
        <Steps status={brief.status} />
        <div className="row small muted">
          <span>
            Owner: <strong data-testid="owner">{brief.ownerName ? `${brief.ownerName} (${OWNER_TYPE_LABEL[brief.ownerType!]})` : "Not assigned"}</strong>
          </span>
          <span>·</span>
          <span>Follow-up owner: {brief.followupOwner}</span>
          <span>·</span>
          <span data-testid="next-action">Next: {brief.nextAction}</span>
          {brief.waitingOnClient && <Pill kind="waiting">Waiting on client</Pill>}
        </div>
      </div>

      <div className="grid grid--side">
        <div className="stack--lg">
          <form action={saveBriefAction} className="card stack">
            <input type="hidden" name="briefId" value={brief.id} />
            <div className="row row--between">
              <span className="card__label">Brief</span>
              <span className="xsmall faint">Drafted with {brief.draftMethod === "template" ? "editable template" : brief.draftMethod.replace("model:", "")}</span>
            </div>
            <div className="grid grid--2">
              <label className="field">
                <span>Title</span>
                <input type="text" name="title" defaultValue={brief.title} disabled={!editable} />
              </label>
              <label className="field">
                <span>Type</span>
                <select name="type" defaultValue={brief.type} disabled={!editable}>
                  <option value="page_update">Page update</option>
                  <option value="outreach">Third-party outreach</option>
                  <option value="correction">Brand claim correction</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Buyer question</span>
              <input type="text" name="buyerQuestion" defaultValue={brief.buyerQuestion} disabled={!editable} />
            </label>
            <label className="field">
              <span>Evidence</span>
              <textarea name="evidence" defaultValue={brief.evidence} rows={8} className="mono small" disabled={!editable} />
              <small>
                Linked answers:{" "}
                {gap.checkIds.map((cid, n) => (
                  <Link key={cid} href={`/checks/${cid}`} style={{ marginRight: 8 }}>
                    Answer {n + 1}
                  </Link>
                ))}
              </small>
            </label>
            <label className="field">
              <span>Target page or publisher</span>
              <input type="text" name="target" defaultValue={brief.target} disabled={!editable} />
            </label>
            <label className="field">
              <span>Recommended action</span>
              <textarea name="recommendedAction" defaultValue={brief.recommendedAction} disabled={!editable} />
            </label>
            <div className="grid grid--2">
              <label className="field">
                <span>Expected deliverable</span>
                <textarea name="deliverable" defaultValue={brief.deliverable} disabled={!editable} />
              </label>
              <label className="field">
                <span>Suggested effort</span>
                <textarea name="effort" defaultValue={brief.effort} disabled={!editable} />
              </label>
            </div>
            {editable && (
              <div>
                <SubmitButton variant="ghost" size="sm">
                  Save changes
                </SubmitButton>
              </div>
            )}
          </form>

          {comparison && (
            <section className="card stack" data-testid="comparison">
              <div className="row row--between">
                <h2 className="section-title">Baseline vs follow-up</h2>
                <div className="row">
                  {[...new Set([...comparison.baseline, ...comparison.followup].map((c) => c.runMode))].map((m) => (
                    <ModeBadge key={m} mode={m} />
                  ))}
                </div>
              </div>
              <p className="small">{comparison.summary}</p>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th></th>
                      <th>Baseline</th>
                      <th>Follow-up</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{comparison.clientName} mentioned</td>
                      <td>
                        {pct(comparison.baselineClient.rate)} ({comparison.baselineClient.numerator}/{comparison.baselineClient.denominator})
                      </td>
                      <td>
                        {pct(comparison.followupClient.rate)} ({comparison.followupClient.numerator}/{comparison.followupClient.denominator})
                      </td>
                    </tr>
                    <tr>
                      <td>{comparison.competitor} mentioned</td>
                      <td>
                        {pct(comparison.baselineCompetitor.rate)} ({comparison.baselineCompetitor.numerator}/{comparison.baselineCompetitor.denominator})
                      </td>
                      <td>
                        {pct(comparison.followupCompetitor.rate)} ({comparison.followupCompetitor.numerator}/{comparison.followupCompetitor.denominator})
                      </td>
                    </tr>
                    <tr>
                      <td>Owned domain cited</td>
                      <td>
                        {pct(comparison.baselineOwned.rate)} ({comparison.baselineOwned.numerator}/{comparison.baselineOwned.denominator})
                      </td>
                      <td>
                        {pct(comparison.followupOwned.rate)} ({comparison.followupOwned.numerator}/{comparison.followupOwned.denominator})
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="grid grid--2">
                {comparison.excerpts.map((e) => (
                  <div key={e.checkId} className="stack--sm">
                    <span className="label">
                      {e.side} · {formatDate(e.date)} · {e.mode === "live" ? "Live" : "Sample"}
                    </span>
                    <p className="quote small">{e.text}</p>
                    <Link href={`/checks/${e.checkId}`} className="xsmall">
                      Full answer and citations
                    </Link>
                  </div>
                ))}
              </div>
              {comparison.flags.length > 0 && (
                <div className="notice">
                  <strong>Comparability notes</strong>
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                    {comparison.flags.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          <section className="stack">
            <h2 className="section-title">Activity</h2>
            <ol className="timeline">
              {notes.map((n) => (
                <li key={n.id}>
                  <span className="xsmall faint">
                    {formatDateTime(n.createdAt)} · {n.author}
                  </span>
                  <span className="small">{n.body}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="stack">
          {brief.status === "draft" && (
            <form action={approveBriefAction} className="card card--night stack">
              <input type="hidden" name="briefId" value={brief.id} />
              <span className="card__label" style={{ color: "var(--on-night-soft)" }}>
                Review queue
              </span>
              <p className="small muted">This draft cannot be handed off until a strategist approves it.</p>
              <input type="hidden" name="approver" value={client.strategistName} />
              <button type="submit" className="btn btn--ghost">
                Approve as {client.strategistName}
              </button>
            </form>
          )}

          {(brief.status === "approved" || brief.status === "with_owner") && (
            <section className="card card--warm stack" data-testid="handoff">
              <span className="card__label">{brief.status === "with_owner" ? "Reassign" : "Handoff"}</span>
              {ownerChanged && !override && (
                <div className="notice">
                  The playbook now names {client.executionOwnerName} ({OWNER_TYPE_LABEL[client.executionOwnerType]}). This work is still with {brief.ownerName}. Confirm below to reassign it.
                </div>
              )}
              <form method="get" className="stack--sm">
                <label className="field">
                  <span>Execution owner</span>
                  <select name="ownerType" defaultValue={route.ownerType} className="input--sm">
                    <option value="agency">Agency writer</option>
                    <option value="in_house">Client in-house editor</option>
                  </select>
                </label>
                <input type="text" name="ownerName" defaultValue={route.ownerName} className="input--sm" aria-label="Owner name" />
                <button className="btn btn--ghost btn--sm">Preview route</button>
              </form>
              <div className="notice notice--ok small" data-testid="route-preview">
                <strong>Resolved route:</strong> {route.summary}
              </div>
              {(brief.status === "approved" || ownerChanged) && (
                <form action={handoffAction} className="stack--sm">
                  <input type="hidden" name="briefId" value={brief.id} />
                  <input type="hidden" name="ownerType" value={route.ownerType} />
                  <input type="hidden" name="ownerName" value={route.ownerName} />
                  <label className="field">
                    <span>Confirmed by</span>
                    <select name="actor" className="input--sm" defaultValue={client.accountManagerName}>
                      {people.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  <SubmitButton arrow>{brief.status === "with_owner" ? "Confirm reassignment" : "Confirm handoff"}</SubmitButton>
                </form>
              )}
              {route.channel === "client_markdown" && (
                <LinkButton href={`/api/briefs/${brief.id}/markdown`} variant="ghost" size="sm" download>
                  Download client-ready brief
                </LinkButton>
              )}
            </section>
          )}

          {brief.status === "with_owner" && (
            <>
              <form action={statusUpdateAction} className="card stack">
                <input type="hidden" name="briefId" value={brief.id} />
                <span className="card__label">Status update</span>
                <label className="field">
                  <span>Recorded by</span>
                  <select name="author" className="input--sm" defaultValue={client.accountManagerName}>
                    {people.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <textarea name="body" placeholder="What did the owner report?" />
                <input type="text" name="nextAction" defaultValue={brief.nextAction} className="input--sm" aria-label="Next action" />
                <label className="check">
                  <input type="checkbox" name="waitingOnClient" defaultChecked={brief.waitingOnClient} /> Waiting on the client
                </label>
                <SubmitButton size="sm">Add update</SubmitButton>
              </form>
              <form action={shipAction} className="card stack">
                <input type="hidden" name="briefId" value={brief.id} />
                <span className="card__label">Record shipment</span>
                <label className="field">
                  <span>Shipped URL</span>
                  <input type="url" name="url" required placeholder={`https://${client.domains[0] ?? "example.com"}/...`} />
                </label>
                <label className="field">
                  <span>Shipped on</span>
                  <input type="date" name="shippedAt" defaultValue={todayIST()} required />
                </label>
                <label className="field">
                  <span>Follow-up due (optional)</span>
                  <input type="date" name="followupDue" />
                  <small>Defaults to the workflow rule (see templates/rules/workflow.json).</small>
                </label>
                <input type="hidden" name="author" value={client.accountManagerName} />
                <SubmitButton arrow>Mark shipped</SubmitButton>
              </form>
            </>
          )}

          {brief.status === "shipped" && (
            <section className="card stack" data-testid="followup">
              <span className="card__label">Follow-up</span>
              <p className="small">
                Shipped{" "}
                <a href={brief.shippedUrl!} target="_blank" rel="noreferrer">
                  {brief.shippedUrl}
                </a>{" "}
                on {formatDate(brief.shippedAt)}. Due {formatDate(brief.followupDue)} ({isoDate(brief.followupDue) <= todayIST() ? "due now" : "scheduled"}).
              </p>
              <p className="xsmall muted">Reruns prompt v{gap.promptVersion} exactly as it was asked at baseline.</p>
              <form action={followupAction}>
                <input type="hidden" name="briefId" value={brief.id} />
                <input type="hidden" name="mode" value="sample" />
                <SubmitButton arrow block pendingLabel="Running follow-up…">
                  Run follow-up (sample)
                </SubmitButton>
              </form>
              <form action={followupAction} className="stack--sm">
                <input type="hidden" name="briefId" value={brief.id} />
                <input type="hidden" name="mode" value="live" />
                {live && (
                  <label className="field">
                    <span className="xsmall">Live model</span>
                    <select name="model" className="input--sm" defaultValue={models.some((m) => m.slug === baselineModel) ? baselineModel! : (models[0]?.slug ?? "")}>
                      {models.map((m) => (
                        <option key={m.id} value={m.slug}>
                          {m.label}
                          {m.slug === baselineModel ? " (baseline model)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <SubmitButton variant="ghost" block disabled={!live} pendingLabel="Asking the live model…">
                  Run follow-up (live){live ? "" : ": needs OpenRouter"}
                </SubmitButton>
              </form>
              {followups.map((r) => (
                <Link key={r.id} href={`/runs/${r.id}`} className="xsmall">
                  {formatDateTime(r.startedAt)} · {r.mode} · {r.status}
                </Link>
              ))}
            </section>
          )}

          <details className="disclosure card">
            <summary>Markdown preview</summary>
            <pre className="md">{briefMarkdown(brief.id)}</pre>
          </details>
        </aside>
      </div>
    </>
  );
}
