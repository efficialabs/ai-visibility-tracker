/**
 * Visibility metrics. The denominator is always successful answers in the selected sample:
 * failed or pending checks are excluded, and zero successful answers means "no data", not 0%.
 */

export interface MetricCheck {
  status: "pending" | "success" | "failed";
  /** Effective presence per brand (manual correction already applied). */
  mentions: { brand: string; isClient: boolean; present: boolean }[];
  hasOwnedCitation: boolean;
}

export interface Rate {
  numerator: number;
  denominator: number;
  /** null when there are no successful answers. */
  rate: number | null;
}

const rate = (numerator: number, denominator: number): Rate => ({
  numerator,
  denominator,
  rate: denominator === 0 ? null : numerator / denominator,
});

export const successful = <T extends { status: string }>(checks: T[]) => checks.filter((c) => c.status === "success");

export function mentionRate(checks: MetricCheck[], brand: string): Rate {
  const ok = successful(checks);
  // `some` counts the brand at most once per answer.
  return rate(ok.filter((c) => c.mentions.some((m) => m.brand === brand && m.present)).length, ok.length);
}

export function ownedCitationRate(checks: MetricCheck[]): Rate {
  const ok = successful(checks);
  return rate(ok.filter((c) => c.hasOwnedCitation).length, ok.length);
}

export function formatRate(r: Rate): string {
  if (r.rate === null) return "No data";
  return `${Math.round(r.rate * 100)}%`;
}

export function formatCount(r: Rate): string {
  if (r.rate === null) return "0 successful answers";
  return `${r.numerator} of ${r.denominator} successful answers`;
}
