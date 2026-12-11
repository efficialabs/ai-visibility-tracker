import Link from "next/link";
import { assessGapAction, draftBriefAction, overrideGapAction } from "@/app/actions";
import { ClientTabs } from "@/components/ClientTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { Empty, Flash, LinkButton, PageHead, Pill, StatusPill } from "@/components/ui";
import { excerptFor } from "@/lib/generate/briefs";
import { loadClient, type SP } from "@/lib/page-helpers";
import { liveReady } from "@/lib/providers/openrouter";
import { getCheck, listGaps, type GapView } from "@/lib/repo";

function YesNo({ gap, field, label, value, back }: { gap: GapView; field: "isRecommendation" | "actionable"; label: string; value: boolean | null; back: string }) {
  return (
    <form action={assessGapAction} className="stack--sm">
      <input type="hidden" name="gapId" value={gap.id} />
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="back" value={back} />
      <span className="label">{label}</span>
      <div className="row" style={{ gap: 6 }}>
        <SubmitButton size="sm" variant={value === true ? "primary" : "ghost"} name="value" value="yes">
          Yes
        </SubmitButton>
        <SubmitButton size="sm" variant={value === false ? "primary" : "ghost"} name="value" value="no">
          No
        </SubmitButton>
        {value !== null && (
          <SubmitButton size="sm" variant="ghost" name="value" value="clear">
            Clear
          </SubmitButton>
        )}
      </div>
    </form>
  );
}

export default async function Gaps({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const client = await loadClient(params);
  const sp = await searchParams;
  const back = `/clients/${client.slug}/gaps`;
  const gaps = listGaps(client.id);
  const live = liveReady().ready;

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Visibility gaps"
        title="Where competitors appear without you"
        intro={`A candidate gap opens when a tracked competitor is mentioned and ${client.name} is not. Ranking uses service priority, recurrence across comparable answers, and your assessment. Every factor is shown, and you can override with a note.`}
      />
      <ClientTabs slug={client.slug} active="gaps" />

      {gaps.length === 0 ? (
        <Empty>No gaps yet. Run the approved prompts first.</Empty>
      ) : (
        <ol className="stack" style={{ padding: 0, margin: 0, listStyle: "none" }}>
          {gaps.map((g, i) => {
            const latest = getCheck(g.checkIds[g.checkIds.length - 1]);
            return (
              <li key={g.id} id={g.id} className="card" data-testid="gap" style={{ scrollMarginTop: 80 }}>
                <div className="row row--between">
                  <div className="row">
                    <Pill kind={i === 0 ? "live" : "approved"}>#{i + 1}</Pill>
                    <span className="card__label">
                      {g.competitor} appears · {client.name} absent
                    </span>
                  </div>
                  <div className="row">
                    <span className="stat__value" style={{ fontSize: "var(--text-h4)" }} data-testid="priority-score">
                      {g.priority.score}
                    </span>
                    <span className="xsmall muted">{g.priority.overridden ? `override (computed ${g.priority.computedScore})` : "priority"}</span>
                  </div>
                </div>
                <p className="prompt-text">{g.promptText}</p>
                <p className="xsmall faint">
                  v{g.promptVersion} · {g.service ?? "Untagged"} · {g.intent ?? "no intent tag"}
                </p>

                <div className="grid grid--3" style={{ alignItems: "start" }}>
                  <div className="stack--sm">
                    <span className="label">Why it ranks here</span>
                    <div className="factors" data-testid="factors">
                      {g.priority.factors.map((f) => (
                        <div key={f.label}>
                          <span className="muted">
                            {f.label}: {f.detail}
                          </span>
                          <b>{f.points > 0 ? `+${f.points}` : f.points}</b>
                        </div>
                      ))}
                    </div>
                    {g.priority.overridden && <p className="xsmall">Override note: {g.overrideNote}</p>}
                  </div>
                  <div className="stack">
                    <YesNo gap={g} field="isRecommendation" label={`Was ${g.competitor} recommended?`} value={g.isRecommendation} back={back} />
                    <YesNo gap={g} field="actionable" label="Is there an actionable fix?" value={g.actionable} back={back} />
                  </div>
                  <div className="stack--sm">
                    <span className="label">Evidence</span>
                    {latest?.answer && <p className="quote small">{excerptFor(latest.answer, g.competitor)}</p>}
                    <div className="row" style={{ gap: 8 }}>
                      {g.checkIds.map((id, n) => (
                        <Link key={id} href={`/checks/${id}`} className="xsmall" data-testid="evidence-link">
                          Answer {n + 1}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>

                <hr className="rule" />
                <div className="row row--between" style={{ alignItems: "end" }}>
                  <details className="disclosure">
                    <summary>Override priority</summary>
                    <form action={overrideGapAction} className="row" style={{ alignItems: "end" }}>
                      <input type="hidden" name="gapId" value={g.id} />
                      <input type="hidden" name="back" value={back} />
                      <label className="field" style={{ width: 110 }}>
                        <span>Score</span>
                        <input type="number" step="0.5" name="score" defaultValue={g.overrideScore ?? g.priority.computedScore} className="input--sm" />
                      </label>
                      <label className="field" style={{ minWidth: 280 }}>
                        <span>Justification</span>
                        <input type="text" name="note" defaultValue={g.overrideNote ?? ""} placeholder="Why this should rank differently" className="input--sm" />
                      </label>
                      <SubmitButton size="sm">Save override</SubmitButton>
                      {g.priority.overridden && (
                        <SubmitButton size="sm" variant="ghost" name="clear" value="1">
                          Remove
                        </SubmitButton>
                      )}
                    </form>
                  </details>

                  {g.brief ? (
                    <div className="row">
                      <StatusPill status={g.brief.status} />
                      <LinkButton href={`/briefs/${g.brief.id}`} size="sm" arrow>
                        Open brief
                      </LinkButton>
                    </div>
                  ) : (
                    <form action={draftBriefAction} className="row" style={{ alignItems: "end" }}>
                      <input type="hidden" name="gapId" value={g.id} />
                      <input type="hidden" name="back" value={back} />
                      <label className="field">
                        <span>Brief type</span>
                        <select name="type" className="input--sm" defaultValue="page_update">
                          <option value="page_update">Page update</option>
                          <option value="outreach">Third-party outreach</option>
                          <option value="correction">Brand claim correction</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>Draft with</span>
                        <select name="mode" className="input--sm" defaultValue={live ? "live" : "sample"}>
                          <option value="sample">Editable template</option>
                          <option value="live" disabled={!live}>
                            AI-assisted{live ? "" : " (needs OpenRouter)"}
                          </option>
                        </select>
                      </label>
                      <SubmitButton size="sm" arrow pendingLabel="Drafting…">
                        Draft brief
                      </SubmitButton>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
