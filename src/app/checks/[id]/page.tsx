import Link from "next/link";
import { notFound } from "next/navigation";
import { correctMentionAction } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, LinkButton, ModeBadge, PageHead, Pill, StatusPill } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import type { SP } from "@/lib/page-helpers";
import { getCheck, getClient, getDbGapsForCheck } from "@/lib/repo";

export default async function CheckPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const check = getCheck(id);
  if (!check) notFound();
  const client = getClient(check.clientId)!;
  const back = `/checks/${check.id}`;
  const gaps = getDbGapsForCheck(check.id);

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow={`${client.name} · saved answer`}
        title={<span className="prompt-text" style={{ fontSize: "var(--text-h4)" }}>{check.promptText}</span>}
        actions={
          <>
            <ModeBadge mode={check.runMode} />
            <StatusPill status={check.status} />
          </>
        }
      />
      <div className="row small muted" style={{ marginBottom: 24 }}>
        <span>Prompt v{check.promptVersion}</span>
        <span>·</span>
        <span>{formatDateTime(check.completedAt ?? check.runStartedAt)}</span>
        <span>·</span>
        <span>{check.collectionMethod}</span>
        <span>·</span>
        <span>Model {check.model ?? "—"}</span>
        <span>·</span>
        <Link href={`/runs/${check.runId}`}>Open run</Link>
      </div>

      <div className="grid grid--side">
        <div className="stack">
          {check.status === "success" ? (
            <div className="answer" data-testid="answer">
              {check.answer}
            </div>
          ) : (
            <div className="notice notice--error">{check.error ?? "This check has not completed."}</div>
          )}
          {check.attemptLog.length > 1 && (
            <details className="disclosure">
              <summary>Attempt history ({check.attemptLog.length})</summary>
              <ol className="timeline">
                {check.attemptLog.map((a) => (
                  <li key={a.attempt}>
                    <span className="xsmall faint">
                      Attempt {a.attempt} · {formatDateTime(a.at)}
                    </span>
                    <span className="small">{a.status === "success" ? "Succeeded" : `Failed: ${a.error}`}</span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>

        <aside className="stack">
          <section className="card stack">
            <span className="card__label">Visible citations ({check.citations.length})</span>
            {check.citations.length === 0 && <p className="small muted">The provider returned no citations.</p>}
            {check.citations.map((c) => (
              <div key={c.id} className="stack--sm">
                <a href={c.url} target="_blank" rel="noreferrer" className="small" style={{ wordBreak: "break-all" }}>
                  {c.title || c.url}
                </a>
                <div className="row">
                  <span className="xsmall faint">{c.domain}</span>
                  {c.isOwned && <Pill kind="completed">Owned</Pill>}
                </div>
              </div>
            ))}
          </section>

          {check.status === "success" && (
            <section className="card stack">
              <span className="card__label">Brand mentions</span>
              {check.mentions.map((m) => (
                <form key={m.id} action={correctMentionAction} className="stack--sm" data-testid={`mention-${m.brand}`}>
                  <div className="row row--between">
                    <strong className="small">
                      {m.brand}
                      {m.isClient && " (client)"}
                    </strong>
                    <Pill kind={m.present ? "completed" : "draft"}>{m.present ? "Mentioned" : "Absent"}</Pill>
                  </div>
                  <span className="xsmall faint">
                    Auto: {m.autoPresent ? `matched “${m.matchedTerm}”` : "no match"}
                    {m.ambiguous && " · ambiguous, please review"}
                    {m.manualPresent !== null && ` · corrected${m.manualNote ? `: ${m.manualNote}` : ""}`}
                  </span>
                  {(m.ambiguous || m.manualPresent !== null) && (
                    <>
                      <input type="hidden" name="mentionId" value={m.id} />
                      <input type="hidden" name="back" value={back} />
                      <div className="row">
                        <select name="value" defaultValue={m.manualPresent === null ? "auto" : m.manualPresent ? "present" : "absent"} className="input--sm" style={{ width: "auto" }}>
                          <option value="auto">Use automatic match</option>
                          <option value="present">Mentioned</option>
                          <option value="absent">Not a mention</option>
                        </select>
                        <SubmitButton size="sm" variant="ghost">
                          Save
                        </SubmitButton>
                      </div>
                      <input type="text" name="note" placeholder="Why (optional)" defaultValue={m.manualNote ?? ""} className="input--sm" />
                    </>
                  )}
                </form>
              ))}
              {!check.mentions.some((m) => m.ambiguous) && <p className="xsmall faint">Clear matches only. Ambiguous matches show a correction control.</p>}
            </section>
          )}

          {gaps.length > 0 && (
            <section className="card card--warm stack">
              <span className="card__label">Gaps from this answer</span>
              {gaps.map((g) => (
                <Link key={g.id} href={`/clients/${client.slug}/gaps#${g.id}`} className="small">
                  {g.competitor} appears, {client.name} absent
                </Link>
              ))}
            </section>
          )}
          <LinkButton href={`/clients/${client.slug}/gaps`} variant="ghost" size="sm">
            All gaps
          </LinkButton>
        </aside>
      </div>
    </>
  );
}
