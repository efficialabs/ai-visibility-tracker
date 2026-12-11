import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/db";
import { createClient, createPrompt, upsertTemplate, type IndustryTemplate } from "./repo";
import { executeRun } from "./runs";
import type { OwnerType, Service } from "./types";

interface DemoFile {
  agency: { name: string; strategist: string; accountManager: string; writer: string };
  clients: {
    id: string;
    slug: string;
    name: string;
    aliases: string[];
    domains: string[];
    buyers: string[];
    markets: string[];
    services: Service[];
    competitorNames: string[];
    brandFacts: string[];
    executionOwnerType: OwnerType;
    executionOwnerName: string;
    prompts: { key: string; service: string; intent: string; text: string }[];
  }[];
}

const read = <T>(...p: string[]) => JSON.parse(fs.readFileSync(path.join(process.cwd(), ...p), "utf8")) as T;

/** Wipe all records and load the two fictional demo accounts plus a backdated sample run. */
export async function seedDemo(opts: { historyDaysAgo?: number } = {}) {
  const db = getDb();
  db.exec(`
    DELETE FROM brief_notes; DELETE FROM gap_checks; DELETE FROM mentions; DELETE FROM citations;
    DELETE FROM checks; DELETE FROM runs; DELETE FROM briefs; DELETE FROM gaps;
    DELETE FROM prompt_versions; DELETE FROM prompts; DELETE FROM clients; DELETE FROM industry_templates;`);

  const template = read<IndustryTemplate>("templates", "industry", "b2b-payroll.json");
  upsertTemplate(template);
  const demo = read<DemoFile>("fixtures", "demo-clients.json");

  const historyAt = new Date(Date.now() - (opts.historyDaysAgo ?? 21) * 86_400_000).toISOString();
  for (const c of demo.clients) {
    // Both clients start from the same industry template, then get their own playbook.
    const competitors = c.competitorNames.map((name) => {
      const found = template.data.competitors.find((x) => x.name === name);
      if (!found) throw new Error(`Competitor ${name} is not in the template`);
      return found;
    });
    const client = createClient(
      {
        slug: c.slug,
        name: c.name,
        templateId: template.id,
        aliases: c.aliases,
        domains: c.domains,
        buyers: c.buyers,
        markets: c.markets,
        services: c.services,
        competitors,
        brandFacts: c.brandFacts,
        executionOwnerType: c.executionOwnerType,
        executionOwnerName: c.executionOwnerName,
        strategistName: demo.agency.strategist,
        accountManagerName: demo.agency.accountManager,
      },
      c.id,
    );
    for (const p of c.prompts) {
      createPrompt({ clientId: client.id, text: p.text, status: "approved", service: p.service, intent: p.intent, fixtureKey: p.key, sourceNote: "Demo seed" });
    }
    await executeRun({ clientId: client.id, mode: "sample", phase: "history", at: historyAt });
  }
  return demo;
}
