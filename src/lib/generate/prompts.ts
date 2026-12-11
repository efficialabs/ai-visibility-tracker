import { openai, liveModel } from "../providers/openai";
import { readTemplate } from "../rules";
import type { Client, Mode } from "../types";

export interface PromptSuggestion {
  text: string;
  intent: string;
  service: string | null;
}

/** Turn an intake note or sales objection into a short buyer constraint. */
export function constraintFromNote(note: string | null | undefined, markets: string[]): string | null {
  const n = (note ?? "").trim();
  if (!n) return null;
  const hire = n.match(/hir(?:e|ing)\b[^.?!]*?\bin\s+([A-Z][\p{L}-]+(?:\s[A-Z][\p{L}-]+)?)/u);
  if (hire) return `hiring employees in ${hire[1]}`;
  const market = markets.find((m) => n.toLowerCase().includes(m.toLowerCase()));
  if (market) return `operating in ${market}`;
  return n.replace(/^["'“]|["'”.?!]+$/g, "").replace(/^(prospect )?objection:\s*/i, "").toLowerCase();
}

const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);

export function templateSuggestions(client: Client, service: string | null, note?: string | null): PromptSuggestion[] {
  const { templates } = readTemplate<{ templates: { intent: string; text: string }[] }>("prompts", "buyer-prompts.json");
  const constraint = constraintFromNote(note, client.markets);
  const vars = {
    service: (service ?? client.services[0]?.name ?? "service").toLowerCase(),
    buyer: (client.buyers[0] ?? "buyer").replace(/^(a|an)\s+/i, ""),
    market: client.markets[0] ?? "the US",
    competitor: client.competitors[0]?.name ?? "the market leader",
    constraint: constraint ?? "",
  };
  return templates
    .filter((t) => (constraint ? true : t.intent !== "constraint"))
    .map((t) => ({ text: fill(t.text, vars), intent: t.intent, service }))
    .slice(0, constraint ? 5 : 4);
}

export async function liveSuggestions(client: Client, service: string | null, note?: string | null): Promise<PromptSuggestion[]> {
  const response = await openai().responses.create({
    model: liveModel(),
    input: [
      {
        role: "system",
        content:
          "You write high-intent questions that real B2B buyers type into AI assistants while choosing a vendor. Write each as the buyer would ask it. Never mention the client brand. Cover shortlisting, competitor comparisons and purchase constraints.",
      },
      {
        role: "user",
        content: JSON.stringify({
          service,
          buyers: client.buyers,
          markets: client.markets,
          competitors: client.competitors.map((c) => c.name),
          intake_note_or_objection: note || null,
          count: 5,
        }),
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "prompt_suggestions",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["suggestions"],
          properties: {
            suggestions: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["text", "intent"],
                properties: {
                  text: { type: "string" },
                  intent: { type: "string", enum: ["shortlisting", "comparison", "constraint"] },
                },
              },
            },
          },
        },
      },
    },
  });
  const parsed = JSON.parse(response.output_text) as { suggestions: { text: string; intent: string }[] };
  return parsed.suggestions.map((s) => ({ ...s, service }));
}

export async function generatePromptSuggestions(client: Client, service: string | null, note: string | null, mode: Mode) {
  return mode === "live" ? liveSuggestions(client, service, note) : templateSuggestions(client, service, note);
}
