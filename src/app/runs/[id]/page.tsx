import Link from "next/link";
import { notFound } from "next/navigation";
import { retryRunAction } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, LinkButton, ModeBadge, PageHead, StatusPill } from "@/components/ui";
import { formatDateTime, formatUsd } from "@/lib/format";
import type { SP } from "@/lib/page-helpers";
import { checksForRun, getClient, getRun } from "@/lib/repo";
import { runCost, runCounts } from "@/lib/runs";

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const run = getRun(id);
  if (!run) notFound();
  const client = getClient(run.clientId)!;
  const checks = checksForRun(run.id);
  const counts = runCounts(run.id);
  const cost = run.mode === "live" ? runCost(run.id) : null;

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow={`${client.name} · ${run.kind === "followup" ? "Follow-up run" : "Baseline run"}`}
        title={formatDateTime(run.startedAt)}
        intro={`${counts.success} of ${counts.total} checks succeeded. ${run.collectionMethod}, model ${run.model}.${cost !== null ? ` OpenRouter cost ${formatUsd(cost)}.` : ""}`}
        actions={
          <>
            <ModeBadge mode={run.mode} />
            <StatusPill status={run.status} />
          </>
        }
      />
      <div className="row" style={{ marginBottom: 24 }}>
        <LinkButton href={`/clients/${client.slug}/runs`} variant="ghost" size="sm">
          ← All runs
        </LinkButton>
        {counts.failed > 0 && (
          <form action={retryRunAction}>
            <input type="hidden" name="runId" value={run.id} />
            <SubmitButton size="sm" pendingLabel="Retrying…">
              Retry {counts.failed} failed {counts.failed === 1 ? "check" : "checks"}
            </SubmitButton>
          </form>
        )}
        {run.briefId && (
          <LinkButton href={`/briefs/${run.briefId}`} variant="ghost" size="sm">
            Linked brief
          </LinkButton>
        )}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Prompt</th>
              <th>Outcome</th>
              <th>{client.name}</th>
              <th>Competitors mentioned</th>
              <th>Citations</th>
              <th>Attempts</th>
              {run.mode === "live" && <th>Cost</th>}
            </tr>
          </thead>
          <tbody>
            {checks.map((c) => {
              const self = c.mentions.find((m) => m.isClient);
              const comps = c.mentions.filter((m) => !m.isClient && m.present);
              return (
                <tr key={c.id} data-testid="check-row" data-status={c.status}>
                  <td style={{ maxWidth: 420 }}>
                    <Link href={`/checks/${c.id}`}>{c.promptText}</Link>
                    <div className="xsmall faint">v{c.promptVersion}</div>
                  </td>
                  <td>
                    <StatusPill status={c.status} />
                    {c.error && <div className="xsmall error-text" style={{ marginTop: 6 }}>{c.error}</div>}
                  </td>
                  <td>{c.status !== "success" ? "—" : self?.present ? `Mentioned${self.ambiguous && self.manualPresent === null ? " (review)" : ""}` : "Absent"}</td>
                  <td>{c.status !== "success" ? "—" : comps.map((m) => m.brand).join(", ") || "None"}</td>
                  <td>
                    {c.status !== "success" ? "—" : `${c.citations.length}${c.citations.some((x) => x.isOwned) ? " · owned" : ""}`}
                  </td>
                  <td>{c.attempt}</td>
                  {run.mode === "live" && <td className="mono">{formatUsd(c.costUsd)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
