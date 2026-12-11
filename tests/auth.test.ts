import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "avt-auth-"));
process.env.DATABASE_PATH = path.join(dir, "auth.db");
delete process.env.ADMIN_PASSWORD;
delete process.env.ADMIN_EMAIL;
delete process.env.OPENROUTER_API_KEY;

const { closeDb } = await import("@/db");
const auth = await import("@/lib/auth/core");
const settings = await import("@/lib/settings");
const { comparabilityFlags } = await import("@/lib/comparability");
const { extractCitations, outputText } = await import("@/lib/providers/openrouter");

afterAll(() => {
  closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("first admin", () => {
  it("creates test@efficialabs.com once, with a one-time password that must be changed", () => {
    const created = auth.ensureAdmin();
    expect(created?.email).toBe("test@efficialabs.com");
    expect(created?.generatedPassword).toBeTruthy();
    const admin = auth.getUserByEmail("TEST@efficialabs.com")!;
    expect(admin.role).toBe("admin");
    expect(admin.mustChangePassword).toBe(true);
    expect(auth.ensureAdmin()).toBeNull();
    // Sign in with the one-time password, then replace it.
    const result = auth.authenticate("test@efficialabs.com", created!.generatedPassword!);
    expect("user" in result).toBe(true);
    auth.setPassword(admin.id, "a-much-better-password", { mustChange: false });
    expect(auth.getUser(admin.id)!.mustChangePassword).toBe(false);
  });
});

describe("passwords and sign-in", () => {
  it("hashes with a salt and verifies", () => {
    const a = auth.hashPassword("correct horse battery");
    expect(a).not.toBe(auth.hashPassword("correct horse battery"));
    expect(auth.verifyPassword("correct horse battery", a)).toBe(true);
    expect(auth.verifyPassword("wrong", a)).toBe(false);
  });

  it("rejects short passwords and duplicate emails", () => {
    expect(() => auth.createUser({ email: "a@x.io", name: "A", role: "member", password: "short" })).toThrow(/at least 10/);
    auth.createUser({ email: "dup@x.io", name: "Dup", role: "member", password: "long-enough-pw" });
    expect(() => auth.createUser({ email: "DUP@x.io", name: "Dup", role: "member", password: "long-enough-pw" })).toThrow(/already has an account/);
  });

  it("gives the same message for an unknown email and a wrong password, and locks after five failures", () => {
    auth.createUser({ email: "lock@x.io", name: "Lock", role: "member", password: "right-password-1" });
    const unknown = auth.authenticate("nobody@x.io", "whatever-pass");
    const wrong = auth.authenticate("lock@x.io", "wrong-password-1");
    expect(unknown).toEqual(wrong);
    for (let i = 0; i < 4; i++) auth.authenticate("lock@x.io", "wrong-password-1");
    const locked = auth.authenticate("lock@x.io", "right-password-1");
    expect("error" in locked && locked.error).toMatch(/Too many failed attempts/);
  });

  it("throttles one address spraying a password across many emails", () => {
    auth.createUser({ email: "spray@x.io", name: "Spray", role: "member", password: "spray-password-1" });
    for (let i = 0; i < 30; i++) auth.authenticate(`victim${i}@x.io`, "Password123", "203.0.113.9");
    const blocked = auth.authenticate("spray@x.io", "spray-password-1", "203.0.113.9");
    expect("error" in blocked && blocked.error).toMatch(/Too many failed attempts/);
    expect("user" in auth.authenticate("spray@x.io", "spray-password-1", "198.51.100.1")).toBe(true);
  });
});

describe("sessions and access", () => {
  it("a session resolves to its user until it is ended, expired or the user is disabled", () => {
    const u = auth.createUser({ email: "sess@x.io", name: "Sess", role: "viewer", password: "session-pass-1" });
    const { token } = auth.createSession(u.id);
    expect(auth.userForToken(token)?.id).toBe(u.id);
    expect(auth.userForToken("not-a-token")).toBeNull();
    auth.setUserStatus(u.id, "disabled");
    expect(auth.userForToken(token)).toBeNull();
    expect("error" in auth.authenticate("sess@x.io", "session-pass-1")).toBe(true);
  });

  it("changing a password signs out other sessions but can keep the current one", () => {
    const u = auth.createUser({ email: "pw@x.io", name: "Pw", role: "member", password: "first-password" });
    const a = auth.createSession(u.id).token;
    const b = auth.createSession(u.id).token;
    auth.setPassword(u.id, "second-password", { mustChange: false, keepSessionToken: a });
    expect(auth.userForToken(a)?.id).toBe(u.id);
    expect(auth.userForToken(b)).toBeNull();
  });

  it("never leaves the workspace without an active admin", () => {
    const admin = auth.getUserByEmail("test@efficialabs.com")!;
    expect(() => auth.setUserRole(admin.id, "member")).toThrow(/only active admin/);
    expect(() => auth.setUserStatus(admin.id, "disabled")).toThrow(/only active admin/);
    expect(() => auth.deleteUser(admin.id)).toThrow(/only active admin/);
    const second = auth.createUser({ email: "admin2@x.io", name: "Second", role: "admin", password: "second-admin-pw" });
    auth.setUserRole(admin.id, "member");
    expect(auth.getUser(admin.id)!.role).toBe("member");
    auth.setUserRole(admin.id, "admin");
    auth.setUserStatus(second.id, "disabled");
  });

  it("ranks roles", () => {
    expect(auth.roleAtLeast("admin", "member")).toBe(true);
    expect(auth.roleAtLeast("member", "admin")).toBe(false);
    expect(auth.roleAtLeast("viewer", "member")).toBe(false);
  });
});

describe("models and provider settings", () => {
  it("starts with one model, adds and removes models, and keeps the drafting model valid", () => {
    expect(settings.listModels().map((m) => m.slug)).toEqual(["openai/gpt-5.5"]);
    expect(() => settings.addModel({ slug: "not a slug", label: "" })).toThrow(/not an OpenRouter model id/);
    const claude = settings.addModel({ slug: "anthropic/claude-test", label: "Claude", defaultForChecks: true });
    expect(() => settings.addModel({ slug: "anthropic/claude-test", label: "" })).toThrow(/already/);
    settings.setSetting("generation_model", claude.slug);
    expect(settings.generationModelSlug()).toBe(claude.slug);
    settings.updateModel(claude.id, { enabled: false });
    expect(settings.generationModelSlug()).toBe("openai/gpt-5.5");
    expect(settings.defaultCheckModels().map((m) => m.slug)).toEqual(["openai/gpt-5.5"]);
    settings.removeModel(claude.id);
    expect(settings.listModels()).toHaveLength(1);
  });

  it("the environment key wins over a saved key", () => {
    expect(settings.openRouterKey()).toEqual({ key: null, source: null });
    settings.setSetting("openrouter_api_key", "sk-or-saved-key-123456");
    expect(settings.openRouterKey().source).toBe("settings");
    process.env.OPENROUTER_API_KEY = "sk-or-env-key-123456";
    expect(settings.openRouterKey()).toEqual({ key: "sk-or-env-key-123456", source: "env" });
    delete process.env.OPENROUTER_API_KEY;
    settings.setSetting("openrouter_api_key", null);
    expect(settings.maskKey("sk-or-v1-abcdef123456")).toBe("sk-or-…3456");
  });

  it("reads web-search settings with safe defaults", () => {
    expect(settings.searchSettings()).toEqual({ engine: "auto", maxResults: 5 });
    settings.setSetting("web_search_engine", "exa");
    settings.setSetting("web_search_max_results", "99");
    expect(settings.searchSettings()).toEqual({ engine: "exa", maxResults: 5 });
  });
});

describe("OpenRouter responses", () => {
  const response = {
    output: [
      { type: "web_search_call" },
      {
        type: "message",
        content: [
          {
            type: "output_text",
            text: "Answer text",
            annotations: [
              { type: "url_citation", url: "https://a.example/x", title: "A" },
              { type: "url_citation", url_citation: { url: "https://b.example/y", title: "B" } },
              { type: "url_citation", url: "https://a.example/x", title: "A again" },
            ],
          },
        ],
      },
    ],
  };

  it("reads citations in both annotation shapes, once each", () => {
    expect(extractCitations(response)).toEqual([
      { url: "https://a.example/x", title: "A" },
      { url: "https://b.example/y", title: "B" },
    ]);
  });

  it("reads the answer text when output_text is missing", () => {
    expect(outputText(response)).toBe("Answer text");
    expect(outputText({ output_text: "Direct" })).toBe("Direct");
  });

  it("flags a model change between baseline and follow-up", () => {
    const side = (model: string) => ({
      checks: [1, 2, 3].map(() => ({ promptVersionId: "pv", promptVersion: 1, collectionMethod: "OpenRouter web-search sample", mode: "live" as const, status: "success", model })),
    });
    expect(comparabilityFlags(side("openai/gpt-5.5"), side("openai/gpt-5.5"))).toEqual([]);
    expect(comparabilityFlags(side("openai/gpt-5.5"), side("anthropic/claude-test")).join(" ")).toMatch(/Model changed/);
  });
});
