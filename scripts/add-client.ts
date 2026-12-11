import fs from "node:fs";
import path from "node:path";
import { closeDb, dbPath } from "../src/db";
import { createClient, createPrompt, getClient, type ClientInput } from "../src/lib/repo";

// Adds one client and its approved prompts from a JSON file, without touching any other data.
// Usage: npm run add-client -- fixtures/clients/canva.json
if (fs.existsSync(".env.local") && typeof process.loadEnvFile === "function") process.loadEnvFile(".env.local");

type ClientFile = Omit<ClientInput, "templateId"> & {
  prompts: { service: string; intent: string; text: string }[];
};

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run add-client -- <path/to/client.json>");
  process.exit(1);
}

const { prompts, ...input } = JSON.parse(fs.readFileSync(path.resolve(file), "utf8")) as ClientFile;

if (getClient(input.slug)) {
  console.log(`Client "${input.slug}" already exists in ${dbPath()}; nothing changed.`);
} else {
  const client = createClient({ ...input, templateId: null });
  for (const p of prompts) {
    createPrompt({ clientId: client.id, text: p.text, status: "approved", service: p.service, intent: p.intent, sourceNote: "Demo prompt" });
  }
  console.log(`Added ${client.name} (${client.id}) with ${prompts.length} approved prompts to ${dbPath()}`);
}
closeDb();
