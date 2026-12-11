import fs from "node:fs";
import { ensureAdmin, getUserByEmail } from "../src/lib/auth/core";
import { closeDb, dbPath } from "../src/db";

// Creates the first admin in an existing database without touching client data.
if (fs.existsSync(".env.local") && typeof process.loadEnvFile === "function") process.loadEnvFile(".env.local");

const created = ensureAdmin();
if (!created) {
  const email = process.env.ADMIN_EMAIL?.trim() || "test@efficialabs.com";
  console.log(getUserByEmail(email) ? `${email} already exists in ${dbPath()}.` : `Users already exist in ${dbPath()}; no admin created.`);
} else if (!created.generatedPassword) {
  console.log(`Created admin ${created.email} in ${dbPath()} with the password from ADMIN_PASSWORD.`);
}
closeDb();
