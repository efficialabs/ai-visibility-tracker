import { formatDate, formatDateTime, pct } from "../format";
import { mentionRate, ownedCitationRate } from "../metrics";
import { checksForClient, getBrief, getClient, getGap, listBriefNotes, listBriefs, listGaps, listRuns } from "../repo";
import { BRIEF_STATUS_LABEL, BRIEF_TYPE_LABEL, MODE_LABEL, OWNER_TYPE_LABEL } from "../types";
import { compareBrief, toMetricCheck } from "../workflow";

/** Client-ready execution brief. Contains only this brief's client's records. */
export function briefMarkdown(briefId: string): string {
  const brief = getBrief(briefId);
  if (!brief) throw new Error("Brief not found");
  const client = getClient(brief.clientId)!;
  const gap = getGap(brief.gapId)!;
  return [
    `# ${brief.title}`,
    "",
    `**Client:** ${client.name}  `,
    `**Brief type:** ${BRIEF_TYPE_LABEL[brief.type]}  `,
    `**Status:** ${BRIEF_STATUS_LABEL[brief.status]}${brief.approvedAt ? ` (approved ${formatDate(brief.approvedAt)})` : ""}  `,
    `**Execution owner:** ${brief.ownerName ? `${brief.ownerName} (${OWNER_TYPE_LABEL[brief.ownerType!]})` : "Not yet assigned"}  `,
    `**Follow-up owner:** ${brief.followupOwner}  `,
    `**Prepared:** ${formatDate(brief.createdAt)}`,
    "",
    "## Buyer question",
    "",
    `> ${brief.buyerQuestion}`,
    "",
    `Tracked competitor appearing without ${client.name}: **${gap.competitor}**.`,
    "",
    "## Evidence",
    "",
    brief.evidence,
    "",
    "## Target page or publisher",
    "",
    brief.target || "To be confirmed",
    "",
    "## Recommended action",
    "",
    brief.recommendedAction,
    "",
    "## Expected deliverable",
    "",
    brief.deliverable,
    "",
    "## Suggested effort",
    "",
    brief.effort,
    "",
    "## Approved brand facts to use",
    "",
    ...(client.brandFacts.length ? client.brandFacts.map((f) => `- ${f}`) : ["- None recorded"]),
    "",
    "---",
    "",
    `Evidence comes from sampled AI answers. Sample size: ${gap.comparableChecks} successful answers. Answers vary between runs; treat this as directional.`,
    "",
  ].join("\n");
}

/** Client recap. Every record in it is filtered to the one client. */
export function recapMarkdown(clientId: string): string {
  const client = getClient(clientId);
  if (!client) throw new Error("Client not found");
  const runs = listRuns(client.id);
  const baseline = checksForClient(client.id, { kind: "baseline" });
  const metricChecks = baseline.map(toMetricCheck);
  const ok = baseline.filter((c) => c.status === "success");
  const failed = baseline.filter((c) => c.status === "failed");
  const methods = [...new Set(runs.map((r) => `${r.collectionMethod} (${MODE_LABEL[r.mode]})`))];
  const first = runs[runs.length - 1]?.startedAt;
  const last = runs[0]?.startedAt;
  const gaps = listGaps(client.id);
  const briefs = listBriefs(client.id);
  const mr = mentionRate(metricChecks, client.name);
  const oc = ownedCitationRate(metricChecks);

  const out: string[] = [
    `# ${client.name}: AI visibility recap`,
    "",
    `**Prepared:** ${formatDate(new Date().toISOString())}  `,
    `**Sample window:** ${formatDate(first)} to ${formatDate(last)}  `,
    `**Collection method:** ${methods.join("; ") || "No runs yet"}  `,
    `**Successful samples:** ${ok.length} (${failed.length} failed checks excluded)  `,
    `**Strategist:** ${client.strategistName} · **Account manager:** ${client.accountManagerName}`,
    "",
    "## Diagnosis",
    "",
    `- ${client.name} was mentioned in ${pct(mr.rate)} of successful answers (${mr.numerator} of ${mr.denominator}).`,
    `- Answers cited a ${client.name} domain in ${pct(oc.rate)} of successful answers (${oc.numerator} of ${oc.denominator}).`,
    ...client.competitors.map((c) => {
      const r = mentionRate(metricChecks, c.name);
      return `- ${c.name} was mentioned in ${pct(r.rate)} (${r.numerator} of ${r.denominator}).`;
    }),
    "",
    "### Top gaps",
    "",
    ...(gaps.length
      ? gaps.slice(0, 5).map((g) => `- **${g.competitor}** appears without ${client.name} for "${g.promptText}" (${g.gapChecks} of ${g.comparableChecks} answers, priority ${g.priority.score}${g.priority.overridden ? ", strategist override" : ""}).`)
      : ["- No open gaps in the sampled answers."]),
    "",
    "## Work and who did it",
    "",
  ];
  if (!briefs.length) out.push("- No briefs yet.", "");
  for (const b of briefs) {
    out.push(`### ${b.title}`, "");
    out.push(`- Status: ${BRIEF_STATUS_LABEL[b.status]}${b.waitingOnClient ? " (waiting on client)" : ""}`);
    out.push(`- Diagnosis and brief: ${b.followupOwner} (agency strategist)`);
    out.push(`- Executed by: ${b.ownerName ? `${b.ownerName}, ${OWNER_TYPE_LABEL[b.ownerType!]}${b.ownerType === "in_house" ? ` at ${client.name}` : " at the agency"}` : "Not yet assigned"}`);
    if (b.shippedUrl) out.push(`- Shipped: ${b.shippedUrl} on ${formatDate(b.shippedAt)}`);
    const cmp = compareBrief(b.id);
    if (cmp) {
      out.push(`- Observed change: ${cmp.summary}`);
      for (const f of cmp.flags) out.push(`  - Note: ${f}`);
    } else if (b.status === "shipped") {
      out.push(`- Follow-up check due ${formatDate(b.followupDue)}.`);
    }
    out.push(`- Next action: ${b.nextAction} (owner: ${b.status === "shipped" ? b.followupOwner : b.ownerName ?? b.followupOwner})`);
    const notes = listBriefNotes(b.id).slice(0, 3);
    if (notes.length) out.push(`- Latest updates: ${notes.map((n) => `${formatDate(n.createdAt)}: ${n.body}`).join(" | ")}`);
    out.push("");
  }
  out.push("## Next decisions", "");
  const decisions = [
    ...briefs.filter((b) => b.status === "draft").map((b) => `Approve or revise "${b.title}" (${client.strategistName}).`),
    ...briefs.filter((b) => b.waitingOnClient).map((b) => `${client.name} to confirm status of "${b.title}" (${b.ownerName}).`),
    ...briefs.filter((b) => b.status === "shipped" && !compareBrief(b.id)).map((b) => `Run follow-up check for "${b.title}" by ${formatDate(b.followupDue)} (${b.followupOwner}).`),
    ...gaps.filter((g) => !g.brief).slice(0, 3).map((g) => `Decide whether to brief the ${g.competitor} gap on "${g.promptText}".`),
  ];
  out.push(...(decisions.length ? decisions.map((d) => `- ${d}`) : ["- None outstanding."]), "");
  out.push("---", "", `Generated ${formatDateTime(new Date().toISOString())}. Metrics use successful answers only. Sample and live results are labelled by collection method. Before-and-after changes describe the sampled answers and do not prove causation.`, "");
  return out.join("\n");
}
