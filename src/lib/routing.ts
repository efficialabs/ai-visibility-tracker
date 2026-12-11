import type { OwnerType } from "./types";

export interface RouteInput {
  clientName: string;
  executionOwnerType: OwnerType;
  executionOwnerName: string;
  strategistName: string;
}

export interface Route {
  ownerType: OwnerType;
  ownerName: string;
  channel: "internal_assignment" | "client_markdown";
  followupOwner: string;
  summary: string;
}

/** Resolve where an approved brief goes. The strategist always keeps the follow-up. */
export function resolveRoute(input: RouteInput, override?: { ownerType: OwnerType; ownerName: string }): Route {
  const ownerType = override?.ownerType ?? input.executionOwnerType;
  const ownerName = (override?.ownerName ?? input.executionOwnerName).trim();
  if (ownerType === "agency") {
    return {
      ownerType,
      ownerName,
      channel: "internal_assignment",
      followupOwner: input.strategistName,
      summary: `Assign internally to ${ownerName} (agency writer). ${input.strategistName} owns the follow-up.`,
    };
  }
  return {
    ownerType,
    ownerName,
    channel: "client_markdown",
    followupOwner: input.strategistName,
    summary: `Export a client-ready Markdown brief for ${ownerName} (${input.clientName} in-house editor). ${input.strategistName} owns the follow-up.`,
  };
}
