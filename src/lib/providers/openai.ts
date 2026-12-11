import OpenAI from "openai";
import type { ProviderRequest, ProviderResult } from "./types";

export const liveModel = () => process.env.OPENAI_MODEL?.trim() || "gpt-5.5";
export const hasLiveCredentials = () => Boolean(process.env.OPENAI_API_KEY?.trim());

let client: OpenAI | null = null;
export function openai(): OpenAI {
  if (!hasLiveCredentials()) throw new Error("OPENAI_API_KEY is not set. Add it to .env.local to use live mode.");
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 120_000, maxRetries: 1 });
  return client;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function extractCitations(response: any): { url: string; title: string | null }[] {
  const seen = new Map<string, string | null>();
  for (const item of response?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const part of item.content ?? []) {
      for (const a of part?.annotations ?? []) {
        if (a?.type === "url_citation" && a.url && !seen.has(a.url)) seen.set(a.url, a.title ?? null);
      }
    }
  }
  return [...seen].map(([url, title]) => ({ url, title }));
}

/** One buyer question → OpenAI Responses API with web search. The prompt is sent verbatim. */
export async function runLiveCheck(req: ProviderRequest): Promise<ProviderResult> {
  const model = liveModel();
  try {
    const response = await openai().responses.create({
      model,
      tools: [{ type: "web_search" }],
      input: req.promptText,
    });
    const answer = response.output_text?.trim();
    if (!answer) return { ok: false, model, error: "The provider returned no answer text." };
    return { ok: true, model: (response as any).model ?? model, answer, citations: extractCitations(response) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, model, error: `OpenAI request failed: ${message}` };
  }
}
