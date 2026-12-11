export type ServicePriority = "primary" | "secondary";
export type Service = { name: string; priority: ServicePriority };
export type Competitor = { name: string; aliases: string[]; domains: string[] };
export type OwnerType = "agency" | "in_house";
export type Mode = "sample" | "live";
export type RunStatus = "running" | "completed" | "partial" | "failed";
export type CheckStatus = "pending" | "success" | "failed";
export type BriefType = "page_update" | "outreach" | "correction";
export type BriefStatus = "draft" | "approved" | "with_owner" | "shipped";

export interface Client {
  id: string;
  slug: string;
  name: string;
  templateId: string | null;
  aliases: string[];
  domains: string[];
  buyers: string[];
  markets: string[];
  services: Service[];
  competitors: Competitor[];
  brandFacts: string[];
  executionOwnerType: OwnerType;
  executionOwnerName: string;
  strategistName: string;
  accountManagerName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PromptVersion {
  id: string;
  promptId: string;
  version: number;
  text: string;
  createdAt: string;
}

export interface Prompt {
  id: string;
  clientId: string;
  status: "suggested" | "approved" | "archived";
  service: string | null;
  intent: string | null;
  sourceNote: string | null;
  fixtureKey: string | null;
  createdAt: string;
  current: PromptVersion;
  versions: PromptVersion[];
  checkCount: number;
}

export interface Run {
  id: string;
  clientId: string;
  kind: "baseline" | "followup";
  mode: Mode;
  collectionMethod: string;
  model: string;
  status: RunStatus;
  briefId: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface Citation {
  id: string;
  url: string;
  title: string | null;
  domain: string;
  isOwned: boolean;
}

export interface Mention {
  id: string;
  brand: string;
  isClient: boolean;
  autoPresent: boolean;
  matchedTerm: string | null;
  ambiguous: boolean;
  manualPresent: boolean | null;
  manualNote: string | null;
  /** What metrics use: the manual correction if there is one, otherwise the automatic match. */
  present: boolean;
}

export interface Check {
  id: string;
  runId: string;
  promptVersionId: string;
  status: CheckStatus;
  answer: string | null;
  error: string | null;
  attempt: number;
  attemptLog: { attempt: number; at: string; status: CheckStatus; error?: string }[];
  model: string | null;
  /** OpenRouter charge in USD, summed over attempts; null for sample checks or ones made before cost tracking. */
  costUsd: number | null;
  completedAt: string | null;
  citations: Citation[];
  mentions: Mention[];
}

export interface Brief {
  id: string;
  clientId: string;
  gapId: string;
  type: BriefType;
  title: string;
  buyerQuestion: string;
  evidence: string;
  target: string;
  recommendedAction: string;
  deliverable: string;
  effort: string;
  draftMethod: string;
  status: BriefStatus;
  ownerType: OwnerType | null;
  ownerName: string | null;
  followupOwner: string;
  nextAction: string;
  waitingOnClient: boolean;
  approvedAt: string | null;
  handedOffAt: string | null;
  shippedUrl: string | null;
  shippedAt: string | null;
  followupDue: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BriefNote {
  id: string;
  briefId: string;
  author: string;
  body: string;
  createdAt: string;
}

export const MODE_LABEL: Record<Mode, string> = { sample: "Sample", live: "Live" };
export const COLLECTION_METHOD: Record<Mode, string> = {
  sample: "Seeded sample (fixture playback)",
  live: "OpenRouter web-search sample",
};
export const BRIEF_STATUS_LABEL: Record<BriefStatus, string> = {
  draft: "Draft",
  approved: "Approved",
  with_owner: "With owner",
  shipped: "Shipped",
};
export const BRIEF_TYPE_LABEL: Record<BriefType, string> = {
  page_update: "Page update",
  outreach: "Third-party outreach",
  correction: "Brand claim correction",
};
export const OWNER_TYPE_LABEL: Record<OwnerType, string> = { agency: "Agency writer", in_house: "In-house editor" };
