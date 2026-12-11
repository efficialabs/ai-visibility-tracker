export interface SampleSide {
  checks: {
    promptVersionId: string;
    promptVersion: number;
    collectionMethod: string;
    mode: "sample" | "live";
    status: string;
  }[];
}

/** Flags anything that makes a baseline vs follow-up comparison less like-for-like. */
export function comparabilityFlags(baseline: SampleSide, followup: SampleSide): string[] {
  const flags: string[] = [];
  const ok = (s: SampleSide) => s.checks.filter((c) => c.status === "success");
  const b = ok(baseline);
  const f = ok(followup);
  if (b.length === 0) flags.push("No successful baseline answers: there is nothing to compare against.");
  if (f.length === 0) flags.push("No successful follow-up answers yet.");
  const versions = (s: typeof b) => new Set(s.map((c) => c.promptVersion));
  const bv = versions(b);
  const fv = versions(f);
  if (b.length && f.length && [...fv].some((v) => !bv.has(v))) {
    flags.push(`Prompt wording differs: baseline used v${[...bv].join(", v")}, follow-up used v${[...fv].join(", v")}.`);
  }
  const methods = (s: typeof b) => new Set(s.map((c) => c.collectionMethod));
  const bm = methods(b);
  const fm = methods(f);
  if (b.length && f.length && ([...fm].some((m) => !bm.has(m)) || [...bm].some((m) => !fm.has(m)))) {
    flags.push(`Collection method changed: baseline "${[...bm].join(", ")}", follow-up "${[...fm].join(", ")}".`);
  }
  const modes = new Set([...b, ...f].map((c) => c.mode));
  if (modes.has("sample") && modes.has("live")) {
    flags.push("Mixes seeded sample history with live results. Treat the change as illustrative.");
  }
  if (b.length < 3 || f.length < 3) {
    flags.push(`Small sample (${b.length} baseline, ${f.length} follow-up). One answer can swing the rate.`);
  }
  return flags;
}
