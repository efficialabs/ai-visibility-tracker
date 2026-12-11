import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const SCHEMA_PATH = path.join(process.cwd(), "src", "db", "schema.sql");

type DB = Database.Database;
const globalForDb = globalThis as unknown as { __trackerDb?: DB; __trackerDbPath?: string };

export function dbPath(): string {
  const configured = process.env.DATABASE_PATH || "data/tracker.db";
  return configured === ":memory:" ? configured : path.resolve(process.cwd(), configured);
}

/** One shared connection per process (survives Next.js hot reloads). */
export function getDb(): DB {
  const file = dbPath();
  if (globalForDb.__trackerDb && globalForDb.__trackerDbPath === file) return globalForDb.__trackerDb;
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(fs.readFileSync(SCHEMA_PATH, "utf8"));
  globalForDb.__trackerDb = db;
  globalForDb.__trackerDbPath = file;
  return db;
}

export function closeDb(): void {
  globalForDb.__trackerDb?.close();
  globalForDb.__trackerDb = undefined;
  globalForDb.__trackerDbPath = undefined;
}

export function tx<T>(fn: () => T): T {
  return getDb().transaction(fn)();
}

export const now = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
export const json = <T>(value: string | null | undefined, fallback: T): T => {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};
