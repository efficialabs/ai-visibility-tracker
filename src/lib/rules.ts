import fs from "node:fs";
import path from "node:path";

export interface PriorityRules {
  serviceWeights: { primary: number; secondary: number; untagged: number };
  recurrenceWeight: number;
  actionable: { yes: number; no: number; unassessed: number };
  recommendation: { yes: number; no: number; unverified: number };
}

export interface WorkflowRules {
  followupDays: number;
  ambiguousAliasMaxLength: number;
}

const root = () => path.join(process.cwd(), "templates");

export function readTemplate<T>(...segments: string[]): T {
  return JSON.parse(fs.readFileSync(path.join(root(), ...segments), "utf8")) as T;
}

export const priorityRules = () => readTemplate<PriorityRules>("rules", "priority.json");
export const workflowRules = () => readTemplate<WorkflowRules>("rules", "workflow.json");
