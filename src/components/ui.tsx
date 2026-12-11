import Link from "next/link";
import type { ReactNode } from "react";
import { formatCount, formatRate, type Rate } from "@/lib/metrics";
import { BRIEF_STATUS_LABEL, type BriefStatus, type Mode } from "@/lib/types";

export function Arrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function LinkButton({ href, children, variant = "primary", size, arrow, download }: { href: string; children: ReactNode; variant?: "primary" | "ghost"; size?: "sm"; arrow?: boolean; download?: boolean }) {
  const cls = ["btn", variant === "ghost" && "btn--ghost", size === "sm" && "btn--sm"].filter(Boolean).join(" ");
  if (download) {
    return (
      <a className={cls} href={href} download>
        {children}
        {arrow && <Arrow />}
      </a>
    );
  }
  return (
    <Link className={cls} href={href}>
      {children}
      {arrow && <Arrow />}
    </Link>
  );
}

export function Pill({ kind, children }: { kind: string; children: ReactNode }) {
  return <span className={`pill pill--${kind}`}>{children}</span>;
}

export function ModeBadge({ mode }: { mode: Mode }) {
  return <Pill kind={mode}>{mode === "live" ? "Live" : "Sample"}</Pill>;
}

export function StatusPill({ status }: { status: string }) {
  const label: Record<string, string> = {
    ...BRIEF_STATUS_LABEL,
    completed: "Completed",
    partial: "Partial",
    failed: "Failed",
    running: "Running",
    success: "Success",
    pending: "Pending",
  };
  return (
    <Pill kind={status}>
      {(status === "failed" || status === "partial") && <span className="dot" />}
      {label[status] ?? status}
    </Pill>
  );
}

export function Steps({ status }: { status: BriefStatus }) {
  const order: BriefStatus[] = ["draft", "approved", "with_owner", "shipped"];
  const idx = order.indexOf(status);
  return (
    <ol className="steps" aria-label="Work status">
      {order.map((s, i) => (
        <li key={s} data-state={i < idx ? "done" : i === idx ? "current" : "todo"} aria-current={i === idx ? "step" : undefined}>
          {BRIEF_STATUS_LABEL[s]}
        </li>
      ))}
    </ol>
  );
}

export function Stat({ label, rate, note }: { label: string; rate: Rate; note?: ReactNode }) {
  return (
    <div className="card">
      <span className="card__label">{label}</span>
      <span className="stat__value">{formatRate(rate)}</span>
      <span className="stat__meta">{formatCount(rate)}</span>
      {note && <span className="xsmall faint">{note}</span>}
    </div>
  );
}

export function Bars({ rows }: { rows: { name: string; rate: Rate; isClient: boolean }[] }) {
  return (
    <div className="bars">
      {rows.map((r) => (
        <div key={r.name} className={`bar${r.isClient ? " bar--client" : ""}`}>
          <span className="bar__name">{r.name}</span>
          <span className="bar__track">
            <span className="bar__fill" style={{ display: "block", width: `${Math.round((r.rate.rate ?? 0) * 100)}%` }} />
          </span>
          <span className="bar__value">
            {formatRate(r.rate)} · {r.rate.numerator}/{r.rate.denominator}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Flash({ notice, error }: { notice?: string; error?: string }) {
  if (!notice && !error) return null;
  return (
    <div className={`notice ${error ? "notice--error" : "notice--ok"}`} role={error ? "alert" : "status"} style={{ marginBottom: 24 }}>
      {error ?? notice}
    </div>
  );
}

export function PageHead({ eyebrow, title, intro, actions }: { eyebrow?: string; title: ReactNode; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={`page-head${actions ? " page-head--row" : ""}`}>
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {intro && <p className="section-intro">{intro}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card card--warm muted small">{children}</div>;
}
