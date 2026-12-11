import Link from "next/link";
import { logoutAction } from "@/app/settings/actions";
import { ROLE_LABEL, type User } from "@/lib/auth/core";

export function UserMenu({ user }: { user: User }) {
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <details className="switcher user-menu">
      <summary className="btn btn--ghost btn--sm" aria-label={`Account menu for ${user.name}`}>
        {initials} ▾
      </summary>
      <div className="switcher__menu">
        <div className="user-menu__who">
          <strong>{user.name}</strong>
          <span className="xsmall muted">
            {user.email} · {ROLE_LABEL[user.role]}
          </span>
        </div>
        {user.role === "admin" && (
          <>
            <Link href="/settings" className="switcher__item">
              <strong>AI provider and models</strong>
            </Link>
            <Link href="/settings/users" className="switcher__item">
              <strong>Users and access</strong>
            </Link>
          </>
        )}
        <Link href="/settings/account" className="switcher__item">
          <strong>My account</strong>
        </Link>
        <form action={logoutAction}>
          <button type="submit" className="switcher__item">
            <strong>Sign out</strong>
          </button>
        </form>
      </div>
    </details>
  );
}
