import { ClientTabs } from "@/components/ClientTabs";
import { Flash, LinkButton, PageHead } from "@/components/ui";
import { recapMarkdown } from "@/lib/export/markdown";
import { loadClient, type SP } from "@/lib/page-helpers";

export default async function Recap({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const client = await loadClient(params);
  const sp = await searchParams;
  const md = recapMarkdown(client.id);
  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead
        eyebrow="Client recap"
        title={`Recap for ${client.name}`}
        intro="Diagnosis, who did what, observed changes in the sampled answers, and the next decisions. Only this client's records are included."
        actions={
          <LinkButton href={`/api/clients/${client.slug}/recap`} arrow download>
            Export Markdown
          </LinkButton>
        }
      />
      <ClientTabs slug={client.slug} active="recap" />
      <pre className="md" data-testid="recap" style={{ maxHeight: "none" }}>
        {md}
      </pre>
    </>
  );
}
