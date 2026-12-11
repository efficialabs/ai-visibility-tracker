import Link from "next/link";
import { runChecksAction } from "@/app/actions";
import { ClientTabs } from "@/components/ClientTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { Empty, Flash, ModeBadge, PageHead, StatusPill } from "@/components/ui";
import { formatDateTime, formatUsd } from "@/lib/format";
import { loadClient, type SP } from "@/lib/page-helpers";
import { liveReady } from "@/lib/providers/openrouter";
import { listModels } from "@/lib/settings";
import { listPrompts, listRuns } from "@/lib/repo";
import { runCost, runCounts } from "@/lib/runs";

export default async function Runs({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const client = await loadClient(params);
  const sp = await searchParams;
  const runs = listRuns(client.id);
  const approved = listPrompts(client.id, "approved");
  const live = liveReady();
  const models = listModels({ enabledOnly: true });

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Answer checks"
        title="Runs"
        intro={`Each run asks every approved prompt once (${approved.length} now) and saves the raw answer, citations, prompt version, model, collection method and outcome.`}
      />
      <ClientTabs slug={client.slug} active="runs" />

      <div className="grid grid--2" style={{ marginBottom: 40 }}>
        <form action={runChecksAction} className="card card--warm stack">
          <input type="hidden" name="clientId" value={client.id} />
          <input type="hidden" name="mode" value="sample" />
          <span className="card__label">Sample run</span>
          <p className="small muted">Plays back seeded, labelled answers. No credentials needed. Results are marked Sample everywhere.</p>
          <div>
            <SubmitButton arrow pendingLabel="Running sample checks…">
              Run approved prompts (sample)
            </SubmitButton>
          </div>
        </form>
        <form action={runChecksAction} className="card stack">
          <input type="hidden" name="clientId" value={client.id} />
          <input type="hidden" name="mode" value="live" />
          <span className="card__label">Live run</span>
          <p className="small muted">
            {live.ready
              ? "Sends each prompt, with web search, to every ticked model through OpenRouter. Each model gets its own run. Takes a minute or two."
              : live.reason}
          </p>
          {live.ready && (
            <fieldset className="stack--sm" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label" style={{ marginBottom: 8 }}>
                Models to ask
              </legend>
              <div className="chips">
                {models.map((m) => (
                  <label key={m.id} className="chip" title={m.slug}>
                    <input type="checkbox" name="models" value={m.slug} defaultChecked={m.defaultForChecks || models.length === 1} />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
              <small className="xsmall faint">An admin can add models in Settings → AI provider and models.</small>
            </fieldset>
          )}
          <div>
            <SubmitButton arrow disabled={!live.ready} pendingLabel="Asking the live models…">
              Run approved prompts (live)
            </SubmitButton>
          </div>
        </form>
      </div>

      {runs.length === 0 ? (
        <Empty>No runs yet.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Started</th>
                <th>Type</th>
                <th>Mode</th>
                <th>Status</th>
                <th>Successful</th>
                <th>Failed</th>
                <th>Collection method · model</th>
                <th>Cost</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const c = runCounts(r.id);
                return (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/runs/${r.id}`}>{formatDateTime(r.startedAt)}</Link>
                    </td>
                    <td>{r.kind === "followup" ? "Follow-up" : "Baseline"}</td>
                    <td>
                      <ModeBadge mode={r.mode} />
                    </td>
                    <td>
                      <StatusPill status={r.status} />
                    </td>
                    <td>
                      {c.success} of {c.total}
                    </td>
                    <td className={c.failed ? "error-text" : undefined}>{c.failed}</td>
                    <td className="muted">
                      {r.collectionMethod} · {r.model}
                    </td>
                    <td className="mono">{r.mode === "live" ? formatUsd(runCost(r.id)) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
