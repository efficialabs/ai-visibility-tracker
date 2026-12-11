import type { Metadata } from "next";
import { PasswordField } from "@/components/PasswordField";
import { SettingsTabs } from "@/components/SettingsTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, PageHead } from "@/components/ui";
import { MIN_PASSWORD_LENGTH, ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/auth/core";
import { requirePageUser } from "@/lib/auth/session";
import type { SP } from "@/lib/page-helpers";
import { changePasswordAction, updateProfileAction } from "../actions";

export const metadata: Metadata = { title: "My account · Settings" };

export default async function Account({ searchParams }: { searchParams: SP }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  const first = user.mustChangePassword;

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead eyebrow="Settings" title="My account" intro={`${user.email} · ${ROLE_LABEL[user.role]}: ${ROLE_DESCRIPTION[user.role].toLowerCase()}.`} />
      {first ? (
        <div className="notice" role="status" style={{ marginBottom: 24 }}>
          You signed in with a temporary password. Choose your own to continue.
        </div>
      ) : (
        <SettingsTabs active="/settings/account" role={user.role} />
      )}

      <div className="grid grid--2">
        <form action={changePasswordAction} className="card stack">
          <input type="hidden" name="back" value="/settings/account" />
          <h2 className="section-title">{first ? "Choose your password" : "Change password"}</h2>
          <label className="field">
            <span>{first ? "Temporary password" : "Current password"}</span>
            <input type="password" name="current" autoComplete="current-password" required />
          </label>
          <PasswordField name="password" label="New password" minLength={MIN_PASSWORD_LENGTH} hint={`At least ${MIN_PASSWORD_LENGTH} characters.`} />
          <PasswordField name="confirm" label="Confirm new password" minLength={MIN_PASSWORD_LENGTH} />
          <div>
            <SubmitButton arrow pendingLabel="Saving…">
              {first ? "Set password and continue" : "Change password"}
            </SubmitButton>
          </div>
          {!first && <p className="xsmall faint">Changing your password signs you out on every other device.</p>}
        </form>

        {!first && (
          <form action={updateProfileAction} className="card card--warm stack">
            <input type="hidden" name="back" value="/settings/account" />
            <h2 className="section-title">Profile</h2>
            <label className="field">
              <span>Name</span>
              <input type="text" name="name" defaultValue={user.name} required minLength={2} maxLength={80} />
              <small>Shown in the header and on the users list.</small>
            </label>
            <label className="field">
              <span>Email</span>
              <input type="email" value={user.email} disabled readOnly />
              <small>An admin can create a new account if your email changes.</small>
            </label>
            <div>
              <SubmitButton variant="ghost" pendingLabel="Saving…">
                Save name
              </SubmitButton>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
