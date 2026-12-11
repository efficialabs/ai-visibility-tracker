/** All dates are shown in the agency's local timezone (set APP_TIMEZONE, default Asia/Kolkata). */
const TZ = process.env.APP_TIMEZONE || "Asia/Kolkata";

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(new Date(iso));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const s = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  }).format(new Date(iso));
  return `${s} ${tzLabel()}`;
}

export function tzLabel(): string {
  return TZ === "Asia/Kolkata" ? "IST" : TZ;
}

export const pct = (rate: number | null) => (rate === null ? "No data" : `${Math.round(rate * 100)}%`);

export function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

export function isoDate(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

/** US dollars at a precision that suits AI spend: cents for big sums, fractions of a cent for single checks. */
export function formatUsd(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return "—";
  if (usd === 0) return "$0.00";
  if (Math.abs(usd) >= 1) return `$${usd.toFixed(2)}`;
  if (Math.abs(usd) >= 0.01) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(4)}`;
}
