/**
 * Users, passwords and sessions. Plain Node and SQLite only (no Next.js imports),
 * so middleware, server actions, scripts and tests can all use it.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getDb, newId, now, tx } from "@/db";

export const ROLES = ["admin", "member", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", member: "Member", viewer: "Viewer" };
export const ROLE_DESCRIPTION: Record<Role, string> = {
  admin: "Everything, plus Settings: AI provider, models and user access",
  member: "Runs checks, edits playbooks and prompts, drafts and ships briefs",
  viewer: "Read-only: can open every client, run and brief, and download exports",
};
const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2 };
export const roleAtLeast = (role: Role, needed: Role) => RANK[role] >= RANK[needed];

export const DEFAULT_ADMIN_EMAIL = "test@efficialabs.com";
export const MIN_PASSWORD_LENGTH = 10;
export const SESSION_COOKIE = "avt_session";
export const SESSION_DAYS = 14;

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: "active" | "disabled";
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: "active" | "disabled";
  password_hash: string;
  must_change_password: number;
  created_at: string;
  last_login_at: string | null;
};

const toUser = (r: UserRow): User => ({
  id: r.id,
  email: r.email,
  name: r.name,
  role: r.role,
  status: r.status,
  mustChangePassword: !!r.must_change_password,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
});

/* --------------------------------------------------------------- passwords */

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), hash.toString("base64")].join("$");
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, n, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = scryptSync(password, Buffer.from(salt, "base64"), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Used when the email is unknown, so a failed sign-in takes the same time either way. */
const DUMMY_HASH = hashPassword(randomBytes(12).toString("hex"));

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > 200) return "Use at most 200 characters.";
  return null;
}

export const generatePassword = () => randomBytes(12).toString("base64url");

/* ------------------------------------------------------------------- users */

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export function listUsers(): User[] {
  return (getDb().prepare("SELECT * FROM users ORDER BY role = 'admin' DESC, name COLLATE NOCASE").all() as UserRow[]).map(toUser);
}

export function getUser(id: string): User | null {
  const row = getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  return row ? toUser(row) : null;
}

export function getUserByEmail(email: string): User | null {
  const row = getDb().prepare("SELECT * FROM users WHERE email = ?").get(normaliseEmail(email)) as UserRow | undefined;
  return row ? toUser(row) : null;
}

const countUsers = () => (getDb().prepare("SELECT COUNT(*) n FROM users").get() as { n: number }).n;
const activeAdmins = () => (getDb().prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND status = 'active'").get() as { n: number }).n;

export function createUser(input: { email: string; name: string; role: Role; password: string; mustChangePassword?: boolean }): User {
  const email = normaliseEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
  if (getUserByEmail(email)) throw new Error(`${email} already has an account.`);
  const problem = passwordProblem(input.password);
  if (problem) throw new Error(`Password: ${problem}`);
  const id = newId("usr");
  const at = now();
  getDb()
    .prepare(
      "INSERT INTO users (id, email, name, role, status, password_hash, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)",
    )
    .run(id, email, input.name.trim() || email, input.role, hashPassword(input.password), input.mustChangePassword ? 1 : 0, at, at);
  return getUser(id)!;
}

/** Refuses any change that would leave the workspace without an active admin. */
function guardLastAdmin(user: User, next: { role?: Role; status?: User["status"]; deleting?: boolean }) {
  const losesAdmin = user.role === "admin" && user.status === "active" && (next.deleting || (next.role && next.role !== "admin") || next.status === "disabled");
  if (losesAdmin && activeAdmins() <= 1) throw new Error("This is the only active admin. Make someone else an admin first.");
}

export function setUserRole(id: string, role: Role) {
  const user = getUser(id);
  if (!user) throw new Error("User not found");
  guardLastAdmin(user, { role });
  getDb().prepare("UPDATE users SET role = ?, updated_at = ? WHERE id = ?").run(role, now(), id);
}

export function setUserStatus(id: string, status: User["status"]) {
  const user = getUser(id);
  if (!user) throw new Error("User not found");
  guardLastAdmin(user, { status });
  tx(() => {
    getDb().prepare("UPDATE users SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), id);
    if (status === "disabled") deleteUserSessions(id);
  });
}

export function deleteUser(id: string) {
  const user = getUser(id);
  if (!user) throw new Error("User not found");
  guardLastAdmin(user, { deleting: true });
  getDb().prepare("DELETE FROM users WHERE id = ?").run(id);
}

export function setUserName(id: string, name: string) {
  if (name.trim().length < 2) throw new Error("Name: use at least 2 characters.");
  getDb().prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").run(name.trim(), now(), id);
}

/** Sets a password. Signs the user out everywhere except, optionally, the session making the change. */
export function setPassword(id: string, password: string, opts: { mustChange: boolean; keepSessionToken?: string }) {
  const problem = passwordProblem(password);
  if (problem) throw new Error(`Password: ${problem}`);
  tx(() => {
    getDb()
      .prepare("UPDATE users SET password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?")
      .run(hashPassword(password), opts.mustChange ? 1 : 0, now(), id);
    deleteUserSessions(id, opts.keepSessionToken);
  });
}

export function checkPassword(id: string, password: string): boolean {
  const row = getDb().prepare("SELECT password_hash FROM users WHERE id = ?").get(id) as { password_hash: string } | undefined;
  return row ? verifyPassword(password, row.password_hash) : false;
}

/**
 * First start: create the admin account if nobody can sign in yet.
 * ADMIN_EMAIL / ADMIN_PASSWORD set it explicitly; otherwise test@efficialabs.com gets a
 * one-time password printed to the server log, to be changed at first sign-in.
 */
export function ensureAdmin(): { email: string; generatedPassword: string | null } | null {
  if (countUsers() > 0) return null;
  const email = normaliseEmail(process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL);
  const configured = process.env.ADMIN_PASSWORD?.trim();
  const password = configured || generatePassword();
  createUser({ email, name: "Admin", role: "admin", password, mustChangePassword: !configured });
  if (!configured) {
    console.log(`\n[auth] Created admin ${email} with one-time password: ${password}\n[auth] Sign in and you will be asked to choose a new one.\n`);
  }
  return { email, generatedPassword: configured ? null : password };
}

/* ---------------------------------------------------------------- sign-in */

/* Failed sign-ins, kept in memory: per email (5 per 15 min) and per client IP (30 per 15 min, so one
   password sprayed across many emails is throttled too). Expired entries are pruned as failures come in. */
const failures = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;
const MAX_IP_FAILURES = 30;
const MAX_TRACKED = 10_000;

const live = (f: { first: number } | undefined, at: number) => !!f && at - f.first < WINDOW_MS;

function lockedFor(key: string, limit: number, at: number): number | null {
  const f = failures.get(key);
  return live(f, at) && f!.count >= limit ? WINDOW_MS - (at - f!.first) : null;
}

function recordFailure(key: string, at: number) {
  if (failures.size >= MAX_TRACKED) {
    for (const [k, f] of failures) if (!live(f, at)) failures.delete(k);
    // Still full of live entries (a flood): drop the oldest rather than grow without limit.
    while (failures.size >= MAX_TRACKED) failures.delete(failures.keys().next().value!);
  }
  const f = failures.get(key);
  failures.set(key, live(f, at) ? { count: f!.count + 1, first: f!.first } : { count: 1, first: at });
}

/** Email + password → user, or an error message that does not reveal whether the email exists. */
export function authenticate(email: string, password: string, ip?: string | null): { user: User } | { error: string } {
  const key = normaliseEmail(email);
  const ipKey = ip ? `ip:${ip}` : null;
  const at = Date.now();
  const wait = Math.max(lockedFor(key, MAX_FAILURES, at) ?? 0, ipKey ? (lockedFor(ipKey, MAX_IP_FAILURES, at) ?? 0) : 0);
  if (wait > 0) {
    const mins = Math.ceil(wait / 60_000);
    return { error: `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.` };
  }
  ensureAdmin();
  const row = getDb().prepare("SELECT * FROM users WHERE email = ?").get(key) as UserRow | undefined;
  const ok = verifyPassword(password, row?.password_hash ?? DUMMY_HASH) && !!row;
  if (!ok || !row) {
    recordFailure(key, at);
    if (ipKey) recordFailure(ipKey, at);
    return { error: "That email and password do not match an account." };
  }
  if (row.status !== "active") return { error: "This account is disabled. Ask an admin to re-enable it." };
  failures.delete(key);
  getDb().prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now(), row.id);
  return { user: toUser(row) };
}

/* ---------------------------------------------------------------- sessions */

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function createSession(userId: string): { token: string; expiresAt: Date } {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  getDb().prepare("INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(hashToken(token), userId, now(), expiresAt.toISOString());
  return { token, expiresAt };
}

/** The signed-in user for a cookie token, or null if the session is missing, expired or the user is disabled. */
export function userForToken(token: string | undefined | null): User | null {
  if (!token) return null;
  const row = getDb()
    .prepare("SELECT u.*, s.expires_at AS session_expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?")
    .get(hashToken(token)) as (UserRow & { session_expires: string }) | undefined;
  if (!row) return null;
  if (row.session_expires < now()) {
    deleteSession(token);
    return null;
  }
  return row.status === "active" ? toUser(row) : null;
}

export function deleteSession(token: string) {
  getDb().prepare("DELETE FROM sessions WHERE id = ?").run(hashToken(token));
}

export function deleteUserSessions(userId: string, exceptToken?: string) {
  if (exceptToken) getDb().prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(userId, hashToken(exceptToken));
  else getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

export function pruneExpiredSessions() {
  getDb().prepare("DELETE FROM sessions WHERE expires_at < ?").run(now());
}
