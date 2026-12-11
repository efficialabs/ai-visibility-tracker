import { createClientAction } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, PageHead } from "@/components/ui";
import type { SP } from "@/lib/page-helpers";

export default async function NewClient({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead eyebrow="New client workspace" title="Add a client" intro="Start with the basics. You add buyers, markets, services and competitors in the playbook next." />
      <form action={createClientAction} className="card stack" style={{ maxWidth: 720 }}>
        <div className="grid grid--2">
          <label className="field">
            <span>Brand name</span>
            <input type="text" name="name" required />
          </label>
          <label className="field">
            <span>Workspace slug</span>
            <input type="text" name="slug" required pattern="[a-z0-9-]{2,40}" placeholder="acme-payroll" />
          </label>
          <label className="field">
            <span>Owned domains</span>
            <input type="text" name="domains" placeholder="acme.example" />
          </label>
          <label className="field">
            <span>Execution owner type</span>
            <select name="executionOwnerType">
              <option value="agency">Agency writer</option>
              <option value="in_house">Client in-house editor</option>
            </select>
          </label>
          <label className="field">
            <span>Execution owner name</span>
            <input type="text" name="executionOwnerName" required />
          </label>
          <label className="field">
            <span>Agency strategist</span>
            <input type="text" name="strategistName" required />
          </label>
          <label className="field">
            <span>Account manager</span>
            <input type="text" name="accountManagerName" required />
          </label>
        </div>
        <div>
          <SubmitButton arrow>Create workspace</SubmitButton>
        </div>
      </form>
    </>
  );
}
