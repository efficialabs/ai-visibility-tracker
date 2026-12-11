import { mentionRate, ownedCitationRate } from "./metrics";
import { checksForClient, listRuns } from "./repo";
import type { Client, Run } from "./types";
import { toMetricCheck } from "./workflow";

/** Metrics for one client over a selected sample: one baseline run (default: latest) or all baseline runs. */
export function clientMetrics(client: Client, selection?: string) {
  const runs = listRuns(client.id).filter((r) => r.kind === "baseline" && r.status !== "running");
  const selected: Run | null = selection === "all" ? null : (runs.find((r) => r.id === selection) ?? runs[0] ?? null);
  const checks = selection === "all" ? checksForClient(client.id, { kind: "baseline" }) : selected ? checksForClient(client.id, { runId: selected.id }) : [];
  const metric = checks.map(toMetricCheck);
  const modes = [...new Set(checks.map((c) => c.runMode))];
  const methods = [...new Set(checks.map((c) => c.collectionMethod))];
  return {
    runs,
    selected,
    selection: selection === "all" ? "all" : (selected?.id ?? ""),
    checks,
    modes,
    methods,
    failed: checks.filter((c) => c.status === "failed").length,
    clientRate: mentionRate(metric, client.name),
    ownedRate: ownedCitationRate(metric),
    brandRates: [
      { name: client.name, isClient: true, rate: mentionRate(metric, client.name) },
      ...client.competitors.map((c) => ({ name: c.name, isClient: false, rate: mentionRate(metric, c.name) })),
    ],
  };
}
