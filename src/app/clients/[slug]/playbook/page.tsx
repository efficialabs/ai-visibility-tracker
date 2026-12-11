import { updatePlaybookAction } from "@/app/actions";
import { ClientTabs } from "@/components/ClientTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, PageHead } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { loadClient, type SP } from "@/lib/page-helpers";

export default async function Playbook({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const client = await loadClient(params);
  const sp = await searchParams;
  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Client playbook"
        title={client.name}
        intro={`Last saved ${formatDateTime(client.updatedAt)}. Changes here affect only this client.`}
      />
      <ClientTabs slug={client.slug} active="playbook" />
      <form action={updatePlaybookAction} className="stack--lg">
        <input type="hidden" name="clientId" value={client.id} />
        <section className="grid grid--2">
          <label className="field">
            <span>Brand name</span>
            <input type="text" name="name" defaultValue={client.name} required />
          </label>
          <label className="field">
            <span>Aliases</span>
            <input type="text" name="aliases" defaultValue={client.aliases.join(", ")} />
            <small>Comma separated. Short aliases are flagged for review when matched.</small>
          </label>
          <label className="field">
            <span>Owned domains</span>
            <input type="text" name="domains" defaultValue={client.domains.join(", ")} />
            <small>Citations to these domains (and their subdomains) count as owned.</small>
          </label>
          <label className="field">
            <span>Markets</span>
            <input type="text" name="markets" defaultValue={client.markets.join(", ")} />
          </label>
          <label className="field">
            <span>Target buyers</span>
            <textarea name="buyers" defaultValue={client.buyers.join("\n")} />
            <small>One per line.</small>
          </label>
          <label className="field">
            <span>Services and priority</span>
            <textarea name="services" defaultValue={client.services.map((s) => `${s.name} | ${s.priority}`).join("\n")} />
            <small>One per line: Service name | primary or secondary.</small>
          </label>
          <label className="field">
            <span>Tracked competitors</span>
            <textarea name="competitors" defaultValue={client.competitors.map((c) => `${c.name} | ${c.aliases.join(", ")} | ${c.domains.join(", ")}`).join("\n")} />
            <small>One per line: Name | aliases | domains.</small>
          </label>
          <label className="field">
            <span>Approved brand facts</span>
            <textarea name="brandFacts" defaultValue={client.brandFacts.join("\n")} />
            <small>One per line. Briefs may only use these facts.</small>
          </label>
        </section>

        <section className="card card--warm stack">
          <h2 className="section-title">Execution and follow-up owners</h2>
          <div className="grid grid--2">
            <label className="field">
              <span>Who executes approved briefs</span>
              <select name="executionOwnerType" defaultValue={client.executionOwnerType}>
                <option value="agency">Agency writer (internal assignment)</option>
                <option value="in_house">Client in-house editor (Markdown handoff)</option>
              </select>
            </label>
            <label className="field">
              <span>Execution owner name</span>
              <input type="text" name="executionOwnerName" defaultValue={client.executionOwnerName} required />
            </label>
            <label className="field">
              <span>Agency strategist (follow-up owner)</span>
              <input type="text" name="strategistName" defaultValue={client.strategistName} required />
            </label>
            <label className="field">
              <span>Account manager</span>
              <input type="text" name="accountManagerName" defaultValue={client.accountManagerName} required />
            </label>
          </div>
          <p className="small muted">
            Changing the execution owner does not move existing work by itself. Open a brief to preview the new route and confirm the reassignment.
          </p>
        </section>
        <div>
          <SubmitButton arrow pendingLabel="Saving…">
            Save playbook
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
