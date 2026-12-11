import { LinkButton, PageHead } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <PageHead eyebrow="404" title="Nothing here" intro="That record does not exist, or the demo data was reset." />
      <LinkButton href="/" arrow>
        Back to portfolio
      </LinkButton>
    </>
  );
}
