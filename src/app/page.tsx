import Link from "next/link";
import { resetDemoAction } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Empty, Flash, LinkButton, ModeBadge, PageHead, Pill, StatusPill } from "@/components/ui";
import { requirePageUser } from "@/lib/auth/session";
import { formatDate, pct } from "@/lib/format";
import { followupRunsForBrief, listBriefs, listClients, listGaps, listPrompts } from "@/lib/repo";
import { OWNER_TYPE_LABEL } from "@/lib/types";
import { clientMetrics } from "@/lib/views";

export default async function Portfolio({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  const clients = listClients();
  const byId = new Map(clients.map((c) => [c.id, c]));
  const briefs = listBriefs();
  const today = new Date().toISOString();

  const approvals = [
    ...briefs.filter((b) => b.status === "draft").map((b) => ({ kind: "Brief", id: b.id, href: `/briefs/${b.id}`, title: b.title, clientId: b.clientId, owner: b.followupOwner })),
    ...clients.flatMap((c) =>
      listPrompts(c.id, "suggested").map((p) => ({ kind: "Prompt", id: p.id, href: `/clients/${c.slug}/prompts`, title: p.current.text, clientId: c.id, owner: c.strategistName })),
    ),
  ];
  const active = briefs.filter((b) => b.status === "approved" || b.status === "with_owner");
  const followups = briefs
    .filter((b) => b.status === "shipped")
    .map((b) => ({ brief: b, runs: followupRunsForBrief(b.id) }))
    .sort((a, b) => (a.brief.followupDue ?? "").localeCompare(b.brief.followupDue ?? ""));

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Agency portfolio"
        title="AI visibility across your clients"
        intro="See where AI answers recommend competitors instead of your clients, what is waiting for approval, who owns each action, and which follow-up checks are due."
      />

      <section className="stack" aria-labelledby="accounts">
        <h2 id="accounts" className="section-title">
          Accounts
        </h2>
        <div className="grid grid--2">
          {clients.map((c) => {
            const m = clientMetrics(c);
            const gaps = listGaps(c.id);
            const open = briefs.filter((b) => b.clientId === c.id && b.status !== "shipped").length;
            return (
              <div key={c.id} className="card">
                <div className="row row--between">
                  <span className="card__label">{c.executionOwnerType === "agency" ? "Agency executes" : "In-house executes"}</span>
                  {m.selected && <ModeBadge mode={m.selected.mode} />}
                </div>
                <Link href={`/clients/${c.slug}`} className="card__title">
                  {c.name}
                </Link>
                <div className="grid grid--3">
                  <div>
                    <div className="stat__value">{pct(m.clientRate.rate)}</div>
                    <div className="stat__meta">mention rate · n={m.clientRate.denominator}</div>
                  </div>
                  <div>
                    <div className="stat__value">{gaps.filter((g) => !g.brief).length}</div>
                    <div className="stat__meta">unbriefed gaps</div>
                  </div>
                  <div>
                    <div className="stat__value">{open}</div>
                    <div className="stat__meta">open briefs</div>
                  </div>
                </div>
                <p className="small muted">
                  Execution: {c.executionOwnerName} ({OWNER_TYPE_LABEL[c.executionOwnerType]}) · Strategist: {c.strategistName} · Last run {formatDate(m.selected?.startedAt)}
                </p>
                <div>
                  <LinkButton href={`/clients/${c.slug}`} size="sm" arrow>
                    Open workspace
                  </LinkButton>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="stack--lg" style={{ marginTop: 48 }}>
        <section className="stack" aria-labelledby="approvals">
          <h2 id="approvals" className="section-title">
            Waiting for approval
          </h2>
          {approvals.length === 0 ? (
            <Empty>Nothing waiting for approval.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Item</th>
                    <th>Waiting on</th>
                  </tr>
                </thead>
                <tbody>
                  {approvals.map((a) => (
                    <tr key={a.id}>
                      <td>{byId.get(a.clientId)?.name}</td>
                      <td>
                        <Pill kind="draft">{a.kind}</Pill> <Link href={a.href}>{a.title}</Link>
                      </td>
                      <td>{a.owner}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="stack" aria-labelledby="actions">
          <h2 id="actions" className="section-title">
            Actions with owners
          </h2>
          {active.length === 0 ? (
            <Empty>No approved work in flight.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Work</th>
                    <th>Status</th>
                    <th>Owner</th>
                    <th>Next action</th>
                  </tr>
                </thead>
                <tbody>
                  {active.map((b) => (
                    <tr key={b.id}>
                      <td>{byId.get(b.clientId)?.name}</td>
                      <td>
                        <Link href={`/briefs/${b.id}`}>{b.title}</Link>
                      </td>
                      <td>
                        <div className="row">
                          <StatusPill status={b.status} />
                          {b.waitingOnClient && <Pill kind="waiting">Waiting on client</Pill>}
                        </div>
                      </td>
                      <td>{b.ownerName ? `${b.ownerName} (${OWNER_TYPE_LABEL[b.ownerType!]})` : "Not assigned"}</td>
                      <td>{b.nextAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="stack" aria-labelledby="followups">
          <h2 id="followups" className="section-title">
            Follow-up checks
          </h2>
          {followups.length === 0 ? (
            <Empty>No shipped work yet. Shipped briefs appear here with their follow-up due date.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Shipped work</th>
                    <th>Due</th>
                    <th>Follow-up owner</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>
                  {followups.map(({ brief: b, runs }) => (
                    <tr key={b.id}>
                      <td>{byId.get(b.clientId)?.name}</td>
                      <td>
                        <Link href={`/briefs/${b.id}`}>{b.title}</Link>
                      </td>
                      <td>{formatDate(b.followupDue)}</td>
                      <td>{b.followupOwner}</td>
                      <td>
                        {runs.length ? (
                          <Pill kind="completed">Checked {formatDate(runs[0].startedAt)}</Pill>
                        ) : (b.followupDue ?? "") <= today ? (
                          <Pill kind="partial">Due now</Pill>
                        ) : (
                          <Pill kind="waiting">Scheduled</Pill>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {user.role === "admin" && (
        <section className="card card--warm">
          <span className="card__label">Demo data</span>
          <p className="small muted">Reset both fictional accounts to the starting state of the walkthrough. This deletes every client record in the local database. Users and settings are kept.</p>
          <form action={resetDemoAction}>
            <SubmitButton variant="ghost" size="sm" pendingLabel="Resetting…">
              Reset demo data
            </SubmitButton>
          </form>
        </section>
        )}
      </div>
    </>
  );
}
