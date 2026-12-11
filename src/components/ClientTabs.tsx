import Link from "next/link";

const TABS = [
  ["", "Overview"],
  ["playbook", "Playbook"],
  ["prompts", "Prompts"],
  ["runs", "Runs"],
  ["gaps", "Gaps"],
  ["briefs", "Briefs"],
  ["recap", "Recap"],
] as const;

export function ClientTabs({ slug, active }: { slug: string; active: (typeof TABS)[number][0] }) {
  return (
    <nav className="tabs" aria-label="Client workspace">
      {TABS.map(([key, label]) => (
        <Link key={key} href={`/clients/${slug}${key ? `/${key}` : ""}`} aria-current={key === active ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
