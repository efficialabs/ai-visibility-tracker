import type { Metadata } from "next";
import { loginAction } from "@/app/settings/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash } from "@/components/ui";
import { ensureAdmin } from "@/lib/auth/core";
import type { SP } from "@/lib/page-helpers";

export const metadata: Metadata = { title: "Sign in · AI Visibility Tracker" };

export default async function Login({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  // First start: create the admin now, so the one-time password is already in the server log.
  ensureAdmin();
  return (
    <div className="auth">
      <form action={loginAction} className="card stack auth__card">
        <div className="stack--sm">
          <p className="eyebrow">AI Visibility Tracker</p>
          <h1 style={{ fontSize: "var(--text-h4)" }}>Sign in</h1>
          <p className="small muted">Use the account an admin created for you.</p>
        </div>
        <Flash notice={sp.notice} error={sp.error} />
        <input type="hidden" name="next" value={sp.next ?? ""} />
        <label className="field">
          <span>Email</span>
          <input type="email" name="email" autoComplete="username" defaultValue={sp.email ?? ""} required autoFocus={!sp.email} />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" name="password" autoComplete="current-password" required autoFocus={!!sp.email} />
        </label>
        <SubmitButton block arrow pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
        <p className="xsmall faint">Forgotten your password? Ask an admin to set a temporary one in Settings → Users and access.</p>
      </form>
    </div>
  );
}
