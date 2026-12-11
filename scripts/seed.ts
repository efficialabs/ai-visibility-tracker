import fs from "node:fs";
import { ensureAdmin } from "../src/lib/auth/core";
import { closeDb, dbPath } from "../src/db";
import { seedDemo } from "../src/lib/seed";

// Next.js reads .env.local itself; this script runs outside Next, so load it here (DATABASE_PATH, ADMIN_*).
// Variables already set in the shell win.
if (fs.existsSync(".env.local") && typeof process.loadEnvFile === "function") process.loadEnvFile(".env.local");

seedDemo()
  .then((demo) => {
    console.log(`Seeded ${demo.clients.length} fictional clients into ${dbPath()}`);
    for (const c of demo.clients) console.log(`  - ${c.name}: ${c.prompts.length} approved prompts, execution owner ${c.executionOwnerName} (${c.executionOwnerType})`);
    const admin = ensureAdmin();
    if (admin && !admin.generatedPassword) console.log(`Created admin ${admin.email} with the password from ADMIN_PASSWORD.`);
    if (!admin) console.log("Existing users and settings were kept.");
    closeDb();
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
