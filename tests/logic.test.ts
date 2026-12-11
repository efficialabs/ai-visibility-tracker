import { describe, expect, it } from "vitest";
import { comparabilityFlags } from "@/lib/comparability";
import { constraintFromNote } from "@/lib/generate/prompts";
import { isOwnedDomain, matchBrands } from "@/lib/matching";
import { mentionRate, ownedCitationRate, type MetricCheck } from "@/lib/metrics";
import { scoreGap } from "@/lib/priority";
import { resolveRoute } from "@/lib/routing";

const rules = {
  serviceWeights: { primary: 3, secondary: 1, untagged: 0 },
  recurrenceWeight: 3,
  actionable: { yes: 2, no: -3, unassessed: 0 },
  recommendation: { yes: 1, no: -2, unverified: 0 },
};

const check = (status: MetricCheck["status"], brands: string[], owned = false): MetricCheck => ({
  status,
  mentions: ["Acme", "Rival"].map((b) => ({ brand: b, isClient: b === "Acme", present: brands.includes(b) })),
  hasOwnedCitation: owned,
});

describe("metrics (SOW 04 and measurement rules)", () => {
  it("uses successful answers only: four successes and one failure gives a denominator of four", () => {
    const checks = [check("success", ["Acme"]), check("success", []), check("success", ["Rival"]), check("success", ["Acme", "Rival"]), check("failed", [])];
    const r = mentionRate(checks, "Acme");
    expect(r.denominator).toBe(4);
    expect(r.numerator).toBe(2);
    expect(r.rate).toBe(0.5);
  });

  it("reports no data, not zero, when nothing succeeded", () => {
    expect(mentionRate([check("failed", [])], "Acme").rate).toBeNull();
    expect(ownedCitationRate([]).rate).toBeNull();
  });

  it("treats brand mention and owned citation independently", () => {
    const checks = [check("success", ["Acme"], false), check("success", [], true)];
    expect(mentionRate(checks, "Acme").numerator).toBe(1);
    expect(ownedCitationRate(checks).numerator).toBe(1);
  });
});

describe("brand matching", () => {
  const specs = [
    { brand: "Orchardline Pay", isClient: true, terms: ["Orchardline Pay", "Orchardline", "Orchard"] },
    { brand: "Kestrel Pay", isClient: false, terms: ["Kestrel Pay", "Kestrel"] },
  ];
  it("matches whole words and aliases, once per answer", () => {
    const [client, rival] = matchBrands("Kestrel is popular. Kestrel Pay again. Orchardline too.", specs);
    expect(client.present).toBe(true);
    expect(client.matchedTerm).toBe("Orchardline");
    expect(rival.present).toBe(true);
  });
  it("does not match inside other words", () => {
    expect(matchBrands("Orchardlines and Kestrels", specs).every((m) => !m.present)).toBe(true);
  });
  it("flags a casing mismatch as ambiguous for manual review", () => {
    const [client] = matchBrands("An orchard operator in Washington uses a payroll tool.", specs);
    expect(client.present).toBe(true);
    expect(client.ambiguous).toBe(true);
  });
  it("counts subdomains of owned domains as owned", () => {
    expect(isOwnedDomain("https://www.blog.acme.example/x", ["acme.example"])).toBe(true);
    expect(isOwnedDomain("https://notacme.example/x", ["acme.example"])).toBe(false);
  });
});

describe("priority (SOW 05)", () => {
  it("ranks a recurring primary-service gap above a comparable secondary-service gap", () => {
    const base = { gapChecks: 2, comparableChecks: 2, actionable: null, isRecommendation: null, override: null, serviceName: "x" };
    const primary = scoreGap({ ...base, servicePriority: "primary" }, rules);
    const secondary = scoreGap({ ...base, servicePriority: "secondary" }, rules);
    expect(primary.score).toBeGreaterThan(secondary.score);
    expect(primary.factors.map((f) => f.label)).toEqual(["Service priority", "Recurrence", "Actionable fix", "Recommendation"]);
  });
  it("lets a justified override win while keeping the computed score visible", () => {
    const r = scoreGap({ servicePriority: "secondary", serviceName: "x", gapChecks: 1, comparableChecks: 2, actionable: true, isRecommendation: true, override: { score: 9, note: "Client launch next month" } }, rules);
    expect(r.score).toBe(9);
    expect(r.overridden).toBe(true);
    expect(r.computedScore).toBe(5.5);
  });
});

describe("routing (SOW 07)", () => {
  const input = { clientName: "Acme", strategistName: "Maya", executionOwnerName: "Leo", executionOwnerType: "agency" as const };
  it("assigns agency work internally and keeps the strategist on follow-up", () => {
    const r = resolveRoute(input);
    expect(r.channel).toBe("internal_assignment");
    expect(r.followupOwner).toBe("Maya");
  });
  it("produces a client Markdown handoff for in-house owners", () => {
    const r = resolveRoute({ ...input, executionOwnerType: "in_house", executionOwnerName: "Priya" });
    expect(r.channel).toBe("client_markdown");
    expect(r.ownerName).toBe("Priya");
    expect(r.followupOwner).toBe("Maya");
  });
});

describe("prompt generator and comparability", () => {
  it("turns a hiring-in-Ireland objection into a buyer constraint", () => {
    expect(constraintFromNote("Prospects say they're about to start hiring in Ireland and aren't sure we cover it.", ["Ireland"])).toBe("hiring employees in Ireland");
  });
  it("flags collection-method and sample/live changes", () => {
    const side = (method: string, mode: "sample" | "live") => ({ checks: [{ promptVersionId: "a", promptVersion: 1, collectionMethod: method, mode, status: "success" }] });
    const flags = comparabilityFlags(side("Seeded", "sample"), side("OpenAI", "live"));
    expect(flags.some((f) => f.startsWith("Collection method changed"))).toBe(true);
    expect(flags.some((f) => f.includes("seeded sample history with live"))).toBe(true);
  });
});
