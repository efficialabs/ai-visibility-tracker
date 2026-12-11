import Link from "next/link";
import { ClientTabs } from "@/components/ClientTabs";
import { Empty, Flash, PageHead, Pill, StatusPill } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { loadClient, type SP } from "@/lib/page-helpers";
import { listBriefs } from "@/lib/repo";
import { BRIEF_TYPE_LABEL, OWNER_TYPE_LABEL } from "@/lib/types";

export default async function Briefs({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const client = await loadClient(params);
  const sp = await searchParams;
  const briefs = listBriefs(client.id);
  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead eyebrow="Execution" title="Briefs and work status" intro={`Approved briefs go to ${client.executionOwnerName} (${OWNER_TYPE_LABEL[client.executionOwnerType]}) by default. ${client.strategistName} keeps every follow-up.`} />
      <ClientTabs slug={client.slug} active="briefs" />
      {briefs.length === 0 ? (
        <Empty>No briefs yet. Draft one from a gap.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Brief</th>
                <th>Type</th>
                <th>Status</th>
                <th>Owner</th>
                <th>Next action</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {briefs.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/briefs/${b.id}`}>{b.title}</Link>
                  </td>
                  <td>{BRIEF_TYPE_LABEL[b.type]}</td>
                  <td>
                    <div className="row">
                      <StatusPill status={b.status} />
                      {b.waitingOnClient && <Pill kind="waiting">Waiting on client</Pill>}
                    </div>
                  </td>
                  <td>{b.ownerName ? `${b.ownerName} (${OWNER_TYPE_LABEL[b.ownerType!]})` : "—"}</td>
                  <td>{b.nextAction}</td>
                  <td>{formatDate(b.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
