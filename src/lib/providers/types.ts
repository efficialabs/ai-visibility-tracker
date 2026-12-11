export type Phase = "baseline" | "followup" | "history";

export interface ProviderRequest {
  clientSlug: string;
  promptText: string;
  fixtureKey: string | null;
  phase: Phase;
  attempt: number;
}

export type ProviderResult =
  | { ok: true; answer: string; citations: { url: string; title: string | null }[]; model: string; costUsd?: number | null }
  | { ok: false; error: string; model: string; costUsd?: number | null };
