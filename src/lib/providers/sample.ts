import fs from "node:fs";
import path from "node:path";
import type { ProviderRequest, ProviderResult } from "./types";

export const SAMPLE_MODEL = "seeded-fixture";

interface FixtureAnswer {
  answer: string;
  citations: { url: string; title?: string }[];
}

export interface Fixture {
  key: string;
  /** Lower-case keywords that must all appear in the prompt for text-based matching. */
  match?: string[];
  baseline: FixtureAnswer;
  followup?: FixtureAnswer;
  history?: FixtureAnswer;
  /** Simulates a provider timeout on the first attempt of a baseline run, so retry can be shown. */
  simulate?: "fail_first_attempt";
}

type FixtureFile = { clients: Record<string, Fixture[]> };

export function loadFixtures(): FixtureFile {
  return JSON.parse(fs.readFileSync(path.join(process.cwd(), "fixtures", "sample-answers.json"), "utf8"));
}

export function findFixture(req: Pick<ProviderRequest, "clientSlug" | "promptText" | "fixtureKey">): Fixture | null {
  const list = loadFixtures().clients[req.clientSlug] ?? [];
  if (req.fixtureKey) {
    const byKey = list.find((f) => f.key === req.fixtureKey);
    if (byKey) return byKey;
  }
  const text = req.promptText.toLowerCase();
  return list.find((f) => f.match?.length && f.match.every((k) => text.includes(k.toLowerCase()))) ?? null;
}

/** Plays back seeded answers. No network, no credentials. */
export async function runSampleCheck(req: ProviderRequest): Promise<ProviderResult> {
  const fixture = findFixture(req);
  if (!fixture) {
    return {
      ok: false,
      model: SAMPLE_MODEL,
      error: "No seeded sample answer matches this prompt. Add live credentials or a fixture in fixtures/sample-answers.json.",
    };
  }
  if (fixture.simulate === "fail_first_attempt" && req.phase === "baseline" && req.attempt === 1) {
    return { ok: false, model: SAMPLE_MODEL, error: "Simulated provider timeout (sample mode): no response within 60s. Retry the check." };
  }
  const chosen = (req.phase === "followup" && fixture.followup) || (req.phase === "history" && fixture.history) || fixture.baseline;
  return {
    ok: true,
    model: SAMPLE_MODEL,
    answer: chosen.answer,
    citations: chosen.citations.map((c) => ({ url: c.url, title: c.title ?? null })),
  };
}
