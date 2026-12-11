"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { act, isSafePath, parsed, safeBack, withParams } from "@/lib/action-kit";
import {
  authenticate,
  checkPassword,
  createUser,
  deleteUser,
  getUser,
  ROLES,
  setPassword,
  setUserName,
  setUserRole,
  setUserStatus,
} from "@/lib/auth/core";
import { endSession, requireRole, sessionToken, startSession } from "@/lib/auth/session";
import { fetchCatalogue } from "@/lib/providers/openrouter";
import { addModel, getModel, listModels, openRouterKey, removeModel, SEARCH_ENGINES, setSetting, updateModel } from "@/lib/settings";

const role = z.enum(ROLES);
/** Only same-site paths, and never back to the sign-in page. */
const safeNext = (next: string | undefined) => (next && isSafePath(next) && !next.startsWith("/login") ? next : "/");

/* ------------------------------------------------------------- sign in/out */

export async function loginAction(fd: FormData) {
  const email = String(fd.get("email") ?? "");
  const password = String(fd.get("password") ?? "");
  const next = safeNext(String(fd.get("next") ?? ""));
  // Behind the reverse proxy the client address is the first x-forwarded-for entry.
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  const result = email && password ? authenticate(email, password, ip) : { error: "Enter your email and password." };
  if ("error" in result) redirect(withParams("/login", { error: result.error, next: next === "/" ? undefined : next, email }));
  await startSession(result.user.id);
  redirect(result.user.mustChangePassword ? "/settings/account?first=1" : next);
}

export async function logoutAction() {
  await endSession();
  redirect("/login?notice=" + encodeURIComponent("Signed out."));
}

/* ------------------------------------------------------------- my account */

export async function changePasswordAction(fd: FormData) {
  const input = parsed(
    z.object({ current: z.string().min(1, "enter your current password"), password: z.string(), confirm: z.string(), back: safeBack }),
    fd,
  );
  await act(
    "/settings/account",
    async () => {
      const user = await requireRole("viewer", { allowPasswordChange: true });
      if (!checkPassword(user.id, input.current)) throw new Error("Your current password is not right.");
      if (input.password !== input.confirm) throw new Error("The new passwords do not match.");
      if (input.password === input.current) throw new Error("Choose a password different from the current one.");
      setPassword(user.id, input.password, { mustChange: false, keepSessionToken: (await sessionToken()) ?? undefined });
      return user.mustChangePassword ? { to: "/", notice: "Password set. Welcome to AI Visibility Tracker." } : "Password changed. Other devices have been signed out.";
    },
    "viewer",
    { allowPasswordChange: true },
  );
}

export async function updateProfileAction(fd: FormData) {
  const input = parsed(z.object({ name: z.string().trim().min(2, "use at least 2 characters").max(80), back: safeBack }), fd);
  await act(
    "/settings/account",
    async () => {
      const user = await requireRole("viewer");
      setUserName(user.id, input.name);
      return "Name saved.";
    },
    "viewer",
  );
}

/* ------------------------------------------------------------- AI provider */

export async function saveProviderAction(fd: FormData) {
  const input = parsed(
    z.object({
      apiKey: z.string().trim().optional(),
      clearKey: z.string().optional(),
      generationModel: z.string().optional(),
      engine: z.enum(SEARCH_ENGINES),
      maxResults: z.coerce.number().int().min(1).max(25),
      back: safeBack,
    }),
    fd,
  );
  await act(
    "/settings",
    () => {
      if (input.clearKey === "on") setSetting("openrouter_api_key", null);
      else if (input.apiKey) {
        if (!/^sk-or-[A-Za-z0-9_-]{10,}$/.test(input.apiKey)) throw new Error("That does not look like an OpenRouter key. They start with sk-or-.");
        setSetting("openrouter_api_key", input.apiKey);
      }
      if (input.generationModel !== undefined) {
        if (input.generationModel && !listModels({ enabledOnly: true }).some((m) => m.slug === input.generationModel)) throw new Error("Pick an enabled model for drafting.");
        setSetting("generation_model", input.generationModel || null);
      }
      setSetting("web_search_engine", input.engine);
      setSetting("web_search_max_results", String(input.maxResults));
      const envNote = openRouterKey().source === "env" ? " The OPENROUTER_API_KEY environment variable is in use and takes precedence over a saved key." : "";
      return `AI provider settings saved.${envNote}`;
    },
    "admin",
  );
}

export async function testConnectionAction() {
  await act(
    "/settings",
    async () => {
      const models = await fetchCatalogue({ force: true });
      return `Connected to OpenRouter. ${models.length} models are available to this key.`;
    },
    "admin",
  );
}

export async function addModelAction(fd: FormData) {
  const input = parsed(
    z.object({ slug: z.string().trim().min(3, "enter an OpenRouter model id"), label: z.string().trim().max(60).optional(), defaultForChecks: z.string().optional(), back: safeBack }),
    fd,
  );
  await act(
    "/settings",
    async () => {
      let label = input.label;
      let warning = "";
      if (openRouterKey().key) {
        try {
          const found = (await fetchCatalogue()).find((m) => m.id === input.slug);
          if (!found) throw new Error(`OpenRouter has no model called ${input.slug}. Check the id on openrouter.ai/models.`);
          label ||= found.name.replace(/^[^:]+:\s*/, "");
        } catch (e) {
          if (e instanceof Error && e.message.startsWith("OpenRouter has no model")) throw e;
          warning = " Could not reach OpenRouter to check the id, so test it with a run.";
        }
      }
      const m = addModel({ slug: input.slug, label: label || input.slug, defaultForChecks: input.defaultForChecks === "on" });
      return `${m.label} (${m.slug}) added.${warning}`;
    },
    "admin",
  );
}

export async function updateModelAction(fd: FormData) {
  const input = parsed(
    z.object({ modelId: z.string(), op: z.enum(["enable", "disable", "default_on", "default_off", "rename"]), label: z.string().trim().max(60).optional(), back: safeBack }),
    fd,
  );
  await act(
    "/settings",
    () => {
      const m = getModel(input.modelId);
      if (!m) throw new Error("Model not found");
      const patch =
        input.op === "enable"
          ? { enabled: true }
          : input.op === "disable"
            ? { enabled: false }
            : input.op === "default_on"
              ? { defaultForChecks: true }
              : input.op === "default_off"
                ? { defaultForChecks: false }
                : { label: input.label ?? m.label };
      updateModel(m.id, patch);
      return `${m.slug} updated.`;
    },
    "admin",
  );
}

export async function removeModelAction(fd: FormData) {
  const input = parsed(z.object({ modelId: z.string(), back: safeBack }), fd);
  await act(
    "/settings",
    () => {
      const m = getModel(input.modelId);
      if (!m) throw new Error("Model not found");
      removeModel(m.id);
      return `${m.slug} removed. Past runs keep their answers and model name.`;
    },
    "admin",
  );
}

/* ------------------------------------------------------------- users */

const USERS = "/settings/users";

/** Admins manage other people. Their own role, status and account are changed elsewhere, so nobody locks themselves out. */
async function otherUser(userId: string) {
  const me = await requireRole("admin");
  if (me.id === userId) throw new Error("You cannot change your own access here. Ask another admin.");
  const user = getUser(userId);
  if (!user) throw new Error("User not found");
  return user;
}

export async function createUserAction(fd: FormData) {
  const input = parsed(
    z.object({
      name: z.string().trim().min(2, "use at least 2 characters").max(80),
      email: z.string().trim().email("enter a valid email"),
      role,
      password: z.string(),
      back: safeBack,
    }),
    fd,
  );
  await act(
    USERS,
    () => {
      const user = createUser({ ...input, mustChangePassword: true });
      return `${user.name} can now sign in as ${user.email} with the temporary password you set. They will choose their own at first sign-in.`;
    },
    "admin",
  );
}

export async function setRoleAction(fd: FormData) {
  const input = parsed(z.object({ userId: z.string(), role, back: safeBack }), fd);
  await act(
    USERS,
    async () => {
      const user = await otherUser(input.userId);
      setUserRole(user.id, input.role);
      return `${user.name} is now ${input.role === "admin" ? "an" : "a"} ${input.role}.`;
    },
    "admin",
  );
}

export async function setStatusAction(fd: FormData) {
  const input = parsed(z.object({ userId: z.string(), status: z.enum(["active", "disabled"]), back: safeBack }), fd);
  await act(
    USERS,
    async () => {
      const user = await otherUser(input.userId);
      setUserStatus(user.id, input.status);
      return input.status === "disabled" ? `${user.name} is disabled and has been signed out.` : `${user.name} can sign in again.`;
    },
    "admin",
  );
}

export async function resetPasswordAction(fd: FormData) {
  const input = parsed(z.object({ userId: z.string(), password: z.string(), back: safeBack }), fd);
  await act(
    USERS,
    async () => {
      const user = await otherUser(input.userId);
      setPassword(user.id, input.password, { mustChange: true });
      return `Temporary password set for ${user.name}. They have been signed out and will choose a new password at next sign-in.`;
    },
    "admin",
  );
}

export async function deleteUserAction(fd: FormData) {
  const input = parsed(z.object({ userId: z.string(), confirmEmail: z.string().trim(), back: safeBack }), fd);
  await act(
    USERS,
    async () => {
      const user = await otherUser(input.userId);
      if (user.status !== "disabled") throw new Error("Disable the account before deleting it.");
      if (input.confirmEmail.toLowerCase() !== user.email) throw new Error(`Type ${user.email} to confirm the deletion.`);
      deleteUser(user.id);
      return `${user.email} deleted. Work they recorded keeps their name.`;
    },
    "admin",
  );
}
