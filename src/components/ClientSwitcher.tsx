import Link from "next/link";
import { listClients } from "@/lib/repo";

export function ClientSwitcher() {
  const clients = listClients();
  return (
    <details className="switcher">
      <summary className="btn btn--ghost btn--sm">Switch client ▾</summary>
      <div className="switcher__menu">
        {clients.map((c) => (
          <Link key={c.id} href={`/clients/${c.slug}`} className="switcher__item">
            <strong>{c.name}</strong>
            <span className="xsmall muted">
              {c.executionOwnerType === "agency" ? "Agency executes" : "In-house team executes"} · {c.executionOwnerName}
            </span>
          </Link>
        ))}
        <Link href="/clients/new" className="switcher__item">
          <strong>+ New client</strong>
          <span className="xsmall muted">Start from an industry template</span>
        </Link>
      </div>
    </details>
  );
}
