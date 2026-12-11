import Link from "next/link";
import { ClientTabs } from "@/components/ClientTabs";
import { Bars, Empty, Flash, LinkButton, ModeBadge, PageHead, Stat, StatusPill } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { loadClient, type SP } from "@/lib/page-helpers";
import { listGaps } from "@/lib/repo";
import { OWNER_TYPE_LABEL } from "@/lib/types";
import { clientMetrics } from "@/lib/views";

export default async function Overview({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const client = await loadClient(params);
  const sp = await searchParams;
  const m = clientMetrics(client, sp.run);
  const gaps = listGaps(client.id).slice(0, 3);

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Client workspace"
        title={client.name}
        intro={`Execution: ${client.executionOwnerName} (${OWNER_TYPE_LABEL[client.executionOwnerType]}). Strategist: ${client.strategistName}. Account manager: ${client.accountManagerName}.`}
        actions={
          <LinkButton href={`/clients/${client.slug}/runs`} arrow>
            Run checks
          </LinkButton>
        }
      />
      <ClientTabs slug={client.slug} active="" />

      <div className="stack--lg">
        <form className="row" method="get">
          <label className="field" style={{ minWidth: 320 }}>
            <span>Sample</span>
            <select name="run" defaultValue={m.selection} className="input--sm">
              {m.runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatDateTime(r.startedAt)} · {r.mode === "live" ? "Live" : "Sample"} · {r.status}
                </option>
              ))}
              <option value="all">All baseline runs</option>
            </select>
          </label>
          <button className="btn btn--ghost btn--sm" style={{ alignSelf: "end" }}>
            Show
          </button>
          <div className="row" style={{ alignSelf: "end" }}>
            {m.modes.map((mode) => (
              <ModeBadge key={mode} mode={mode} />
            ))}
            {m.selected && <StatusPill status={m.selected.status} />}
          </div>
        </form>
        {m.modes.length > 1 && <div className="notice">This selection mixes sample and live results. Choose a single run for a like-for-like view.</div>}

        {m.runs.length === 0 ? (
          <Empty>No runs yet. Run the approved prompts to collect answers.</Empty>
        ) : (
          <>
            <div className="grid grid--3">
              <Stat label={`${client.name} mention rate`} rate={m.clientRate} note={m.methods.join("; ")} />
              <Stat label="Owned citation rate" rate={m.ownedRate} note={`Answers citing ${client.domains.join(", ") || "a client domain"}`} />
              <div className="card">
                <span className="card__label">Excluded from denominators</span>
                <span className="stat__value">{m.failed}</span>
                <span className="stat__meta">failed checks in this sample</span>
                {m.failed > 0 && m.selected && (
                  <Link className="xsmall" href={`/runs/${m.selected.id}`}>
                    Review and retry
                  </Link>
                )}
              </div>
            </div>

            <section className="card stack">
              <div className="row row--between">
                <h2 className="section-title">Mentions vs tracked competitors</h2>
                <span className="small muted">Share of successful answers that mention each brand</span>
              </div>
              <Bars rows={m.brandRates} />
            </section>
          </>
        )}

        <section className="stack">
          <div className="row row--between">
            <h2 className="section-title">Highest-priority gaps</h2>
            <LinkButton href={`/clients/${client.slug}/gaps`} variant="ghost" size="sm" arrow>
              All gaps
            </LinkButton>
          </div>
          {gaps.length === 0 ? (
            <Empty>No gaps found in the sampled answers.</Empty>
          ) : (
            <div className="grid grid--3">
              {gaps.map((g) => (
                <Link key={g.id} href={`/clients/${client.slug}/gaps#${g.id}`} className="card" style={{ textDecoration: "none" }}>
                  <span className="card__label">
                    {g.competitor} without {client.name}
                  </span>
                  <span className="card__title">{g.promptText}</span>
                  <span className="small muted">
                    Priority {g.priority.score} · seen in {g.gapChecks} of {g.comparableChecks} answers
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
