import { hostOf } from "../matching";
import { openai, liveModel } from "../providers/openai";
import type { BriefContent, EvidenceCheck, GapView } from "../repo";
import { readTemplate } from "../rules";
import type { BriefType, Client, Mode } from "../types";
import { formatDate } from "../format";

type TemplateSet = Record<BriefType, { title: string; recommendedAction: string; deliverable: string; effort: string }>;

/** Sentences of the answer that name the brand, for quoting as evidence. */
export function excerptFor(answer: string, brand: string, max = 2): string {
  const sentences = answer.split(/(?<=[.!?])\s+/);
  const hits = sentences.filter((s) => s.toLowerCase().includes(brand.toLowerCase()));
  return (hits.length ? hits : sentences).slice(0, max).join(" ").trim();
}

/** Evidence is always built from saved answers, so it stays faithful in sample and live mode. */
export function buildEvidence(client: Client, gap: GapView, checks: EvidenceCheck[]): string {
  const gapChecks = checks.filter((c) => gap.checkIds.includes(c.id));
  const lines = [
    `In ${gap.gapChecks} of ${gap.comparableChecks} successful sampled answers to this question (prompt v${gap.promptVersion}), ${gap.competitor} appeared and ${client.name} did not.`,
    "",
  ];
  for (const c of gapChecks) {
    lines.push(`- ${formatDate(c.runStartedAt)} · ${c.collectionMethod} · check ${c.id}`);
    lines.push(`  > ${excerptFor(c.answer ?? "", gap.competitor)}`);
    if (c.citations.length) lines.push(`  Sources: ${c.citations.map((x) => x.url).join(", ")}`);
  }
  return lines.join("\n");
}

export function suggestTarget(type: BriefType, client: Client, gap: GapView, checks: EvidenceCheck[]): string {
  const gapChecks = checks.filter((c) => gap.checkIds.includes(c.id));
  const competitorDomains = client.competitors.flatMap((c) => c.domains.map(hostOf));
  const citations = gapChecks.flatMap((c) => c.citations);
  const owned = citations.find((c) => c.isOwned);
  const publishers = new Map<string, number>();
  for (const c of citations) {
    if (c.isOwned || competitorDomains.some((d) => c.domain === d || c.domain.endsWith(`.${d}`))) continue;
    publishers.set(c.domain, (publishers.get(c.domain) ?? 0) + 1);
  }
  const topPublisher = [...publishers].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (type === "page_update") {
    return owned?.url ?? `${client.domains[0] ?? "client site"}: ${gap.service ?? "service"} page (confirm the URL)`;
  }
  return topPublisher ?? "Publisher to be confirmed";
}

export function templateBrief(type: BriefType, client: Client, gap: GapView, checks: EvidenceCheck[]): BriefContent {
  const templates = readTemplate<TemplateSet>("briefs", "brief-templates.json");
  const target = suggestTarget(type, client, gap, checks);
  const vars: Record<string, string> = {
    client: client.name,
    competitor: gap.competitor,
    question: gap.promptText,
    service: (gap.service ?? "service").toLowerCase(),
    target,
    domain: client.domains[0] ?? "the client site",
  };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
  const t = templates[type];
  return {
    type,
    title: fill(t.title),
    buyerQuestion: gap.promptText,
    evidence: buildEvidence(client, gap, checks),
    target,
    recommendedAction: fill(t.recommendedAction),
    deliverable: fill(t.deliverable),
    effort: fill(t.effort),
  };
}

export async function liveBrief(type: BriefType, client: Client, gap: GapView, checks: EvidenceCheck[]): Promise<BriefContent> {
  const base = templateBrief(type, client, gap, checks);
  const response = await openai().responses.create({
    model: liveModel(),
    input: [
      {
        role: "system",
        content:
          "You are an agency strategist writing an execution brief to close an AI-visibility gap. Use only the evidence and approved brand facts given. Do not invent statistics or claims. Be specific and concise.",
      },
      {
        role: "user",
        content: JSON.stringify({
          brief_type: type,
          client: client.name,
          approved_brand_facts: client.brandFacts,
          competitor: gap.competitor,
          buyer_question: gap.promptText,
          evidence: base.evidence,
          suggested_target: base.target,
        }),
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "brief",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["title", "target", "recommendedAction", "deliverable", "effort"],
          properties: {
            title: { type: "string" },
            target: { type: "string" },
            recommendedAction: { type: "string" },
            deliverable: { type: "string" },
            effort: { type: "string" },
          },
        },
      },
    },
  });
  const drafted = JSON.parse(response.output_text) as Pick<BriefContent, "title" | "target" | "recommendedAction" | "deliverable" | "effort">;
  return { ...base, ...drafted };
}

export async function draftBriefContent(type: BriefType, client: Client, gap: GapView, checks: EvidenceCheck[], mode: Mode) {
  if (mode === "live") return { content: await liveBrief(type, client, gap, checks), draftMethod: `model:${liveModel()}` };
  return { content: templateBrief(type, client, gap, checks), draftMethod: "template" };
}
