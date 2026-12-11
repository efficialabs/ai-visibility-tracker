import type { PriorityRules } from "./rules";

export interface PriorityInput {
  servicePriority: "primary" | "secondary" | "untagged";
  serviceName: string | null;
  /** Successful checks of this prompt version where the gap appeared. */
  gapChecks: number;
  /** Successful checks of the same prompt version (the comparable set). */
  comparableChecks: number;
  actionable: boolean | null;
  isRecommendation: boolean | null;
  override: { score: number; note: string } | null;
}

export interface PriorityFactor {
  label: string;
  points: number;
  detail: string;
}

export interface PriorityResult {
  score: number;
  computedScore: number;
  overridden: boolean;
  factors: PriorityFactor[];
}

const round = (n: number) => Math.round(n * 10) / 10;

export function scoreGap(input: PriorityInput, rules: PriorityRules): PriorityResult {
  const recurrence = input.comparableChecks > 0 ? input.gapChecks / input.comparableChecks : 0;
  const factors: PriorityFactor[] = [
    {
      label: "Service priority",
      points: rules.serviceWeights[input.servicePriority],
      detail: input.serviceName ? `${input.serviceName} (${input.servicePriority})` : "No service tag",
    },
    {
      label: "Recurrence",
      points: round(recurrence * rules.recurrenceWeight),
      detail: `Seen in ${input.gapChecks} of ${input.comparableChecks} comparable answers`,
    },
    {
      label: "Actionable fix",
      points:
        input.actionable === null ? rules.actionable.unassessed : input.actionable ? rules.actionable.yes : rules.actionable.no,
      detail: input.actionable === null ? "Not yet assessed" : input.actionable ? "Strategist: yes" : "Strategist: no",
    },
    {
      label: "Recommendation",
      points:
        input.isRecommendation === null
          ? rules.recommendation.unverified
          : input.isRecommendation
            ? rules.recommendation.yes
            : rules.recommendation.no,
      detail:
        input.isRecommendation === null
          ? "Not yet verified"
          : input.isRecommendation
            ? "Competitor was recommended"
            : "Mentioned, not recommended",
    },
  ];
  const computedScore = round(factors.reduce((sum, f) => sum + f.points, 0));
  return {
    computedScore,
    score: input.override ? input.override.score : computedScore,
    overridden: Boolean(input.override),
    factors,
  };
}
