import { closeDb, dbPath } from "../src/db";
import { seedDemo } from "../src/lib/seed";

seedDemo()
  .then((demo) => {
    console.log(`Seeded ${demo.clients.length} fictional clients into ${dbPath()}`);
    for (const c of demo.clients) console.log(`  - ${c.name}: ${c.prompts.length} approved prompts, execution owner ${c.executionOwnerName} (${c.executionOwnerType})`);
    closeDb();
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
