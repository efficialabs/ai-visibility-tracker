import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { Role } from "./auth/core";
import { requireRole } from "./auth/session";

/* Shared plumbing for server actions: validate, check the role, run, then redirect back with a notice or error. */

export type Outcome = string | { to: string; notice?: string } | void;

export function withParams(path: string, params: Record<string, string | undefined>) {
  const [base, query = ""] = path.split("?");
  const sp = new URLSearchParams(query);
  sp.delete("notice");
  sp.delete("error");
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

/** A same-site path: starts with one "/", never "//host" or "/\\host" (browsers read a backslash as a slash). */
export const isSafePath = (p: string) => /^\/(?![\/\\])/.test(p) && !p.includes("\\");
export const safeBack = z.string().refine(isSafePath, "must be a path on this site");

/** Run an action, then redirect back with a notice or error. redirect() must stay outside try/catch. */
export async function act(
  back: string,
  fn: () => Promise<Outcome> | Outcome,
  role: Role = "member",
  opts: { allowPasswordChange?: boolean } = {},
): Promise<never> {
  let to = back;
  let notice: string | undefined;
  let error: string | undefined;
  try {
    await requireRole(role, opts);
    const out = await fn();
    if (typeof out === "string") notice = out;
    else if (out) {
      to = out.to;
      notice = out.notice;
    }
  } catch (e) {
    error = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : e instanceof Error ? e.message : String(e);
  }
  revalidatePath("/", "layout");
  redirect(withParams(to, { notice, error }));
}


/**
 * Validate form input; on failure, go back to the form with the problem instead of throwing.
 * `fallback` is where to go when the form carries no `back`, `briefId` or `runId`.
 */
export function parsed<S extends z.ZodTypeAny>(schema: S, fd: FormData, fallback = "/"): z.infer<S> {
  const result = schema.safeParse(form(fd));
  if (result.success) return result.data;
  const get = (k: string) => (typeof fd.get(k) === "string" ? String(fd.get(k)) : "");
  const to = isSafePath(get("back"))
    ? get("back")
    : get("briefId")
      ? `/briefs/${get("briefId")}`
      : get("runId")
        ? `/runs/${get("runId")}`
        : isSafePath(fallback) ? fallback : "/";
  redirect(withParams(to, { error: result.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") }));
}

export const form = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith("$ACTION")));
