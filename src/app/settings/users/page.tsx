import type { Metadata } from "next";
import { PasswordField } from "@/components/PasswordField";
import { SettingsTabs } from "@/components/SettingsTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, PageHead, Pill } from "@/components/ui";
import { listUsers, MIN_PASSWORD_LENGTH, ROLE_DESCRIPTION, ROLE_LABEL, ROLES } from "@/lib/auth/core";
import { requirePageUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import type { SP } from "@/lib/page-helpers";
import { createUserAction, deleteUserAction, resetPasswordAction, setRoleAction, setStatusAction } from "../actions";

export const metadata: Metadata = { title: "Users and access · Settings" };

const BACK = "/settings/users";

export default async function UsersSettings({ searchParams }: { searchParams: SP }) {
  const me = await requirePageUser("admin");
  const sp = await searchParams;
  const users = listUsers();

  return (
    <>
      <Flash notice={sp.notice} error={sp.error} />
      <PageHead eyebrow="Settings" title="Users and access" intro="Who can sign in, and what they can do. Every page and action checks the role on each request." />
      <SettingsTabs active="/settings/users" role={me.role} />

      <div className="stack--lg">
        <section className="grid grid--3">
          {ROLES.map((r) => (
            <div key={r} className="card card--warm stack--sm">
              <span className="card__label">{ROLE_LABEL[r]}</span>
              <p className="small muted">{ROLE_DESCRIPTION[r]}</p>
              <span className="xsmall faint">
                {users.filter((u) => u.role === r && u.status === "active").length} active
              </span>
            </div>
          ))}
        </section>

        <section className="stack">
          <h2 className="section-title">People</h2>
          <div className="table-wrap">
            <table className="table" data-testid="users">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const self = u.id === me.id;
                  return (
                    <tr key={u.id} data-testid="user-row">
                      <td>
                        <strong>{u.name}</strong>
                        {self && <span className="xsmall muted"> (you)</span>}
                        <div className="xsmall muted">{u.email}</div>
                        {u.mustChangePassword && <div className="xsmall faint">Temporary password: changes it at next sign-in</div>}
                      </td>
                      <td>
                        {self ? (
                          ROLE_LABEL[u.role]
                        ) : (
                          <form action={setRoleAction} className="inline-form">
                            <input type="hidden" name="back" value={BACK} />
                            <input type="hidden" name="userId" value={u.id} />
                            <select name="role" defaultValue={u.role} className="input--sm" aria-label={`Role for ${u.email}`}>
                              {ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABEL[r]}
                                </option>
                              ))}
                            </select>
                            <SubmitButton variant="ghost" size="sm" pendingLabel="…">
                              Save
                            </SubmitButton>
                          </form>
                        )}
                      </td>
                      <td>{u.status === "active" ? <Pill kind="completed">Active</Pill> : <Pill kind="failed">Disabled</Pill>}</td>
                      <td className="small muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</td>
                      <td>
                        {self ? (
                          <span className="xsmall faint">Change your password in My account</span>
                        ) : (
                          <details className="disclosure">
                            <summary>Manage</summary>
                            <div className="stack">
                              <form action={setStatusAction}>
                                <input type="hidden" name="back" value={BACK} />
                                <input type="hidden" name="userId" value={u.id} />
                                <input type="hidden" name="status" value={u.status === "active" ? "disabled" : "active"} />
                                <SubmitButton variant="ghost" size="sm" pendingLabel="…">
                                  {u.status === "active" ? "Disable and sign out" : "Re-enable"}
                                </SubmitButton>
                              </form>
                              <form action={resetPasswordAction} className="stack--sm">
                                <input type="hidden" name="back" value={BACK} />
                                <input type="hidden" name="userId" value={u.id} />
                                <PasswordField name="password" label="New temporary password" generate minLength={MIN_PASSWORD_LENGTH} hint="Share it privately. They choose their own at next sign-in." />
                                <div>
                                  <SubmitButton variant="ghost" size="sm" pendingLabel="Saving…">
                                    Set temporary password
                                  </SubmitButton>
                                </div>
                              </form>
                              {u.status === "disabled" && (
                                <form action={deleteUserAction} className="stack--sm">
                                  <input type="hidden" name="back" value={BACK} />
                                  <input type="hidden" name="userId" value={u.id} />
                                  <label className="field">
                                    <span>Delete account</span>
                                    <input type="text" name="confirmEmail" placeholder={u.email} className="input--sm" autoComplete="off" />
                                    <small>Type the email to confirm. Work they recorded keeps their name.</small>
                                  </label>
                                  <div>
                                    <SubmitButton variant="ghost" size="sm" pendingLabel="Deleting…">
                                      Delete permanently
                                    </SubmitButton>
                                  </div>
                                </form>
                              )}
                            </div>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <form action={createUserAction} className="card card--warm stack">
          <input type="hidden" name="back" value={BACK} />
          <h2 className="section-title">Add a person</h2>
          <div className="grid grid--3">
            <label className="field">
              <span>Name</span>
              <input type="text" name="name" required minLength={2} maxLength={80} />
            </label>
            <label className="field">
              <span>Email</span>
              <input type="email" name="email" required autoComplete="off" />
            </label>
            <label className="field">
              <span>Role</span>
              <select name="role" defaultValue="member">
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <PasswordField
            name="password"
            label="Temporary password"
            generate
            minLength={MIN_PASSWORD_LENGTH}
            hint={`At least ${MIN_PASSWORD_LENGTH} characters. Share it privately; they must choose their own at first sign-in.`}
          />
          <div>
            <SubmitButton arrow pendingLabel="Adding…">
              Add person
            </SubmitButton>
          </div>
        </form>
      </div>
    </>
  );
}
