import Link from "next/link";
import type { Role } from "@/lib/auth/core";

const TABS = [
  ["/settings", "AI provider and models", "admin"],
  ["/settings/users", "Users and access", "admin"],
  ["/settings/account", "My account", "viewer"],
] as const;

export function SettingsTabs({ active, role }: { active: (typeof TABS)[number][0]; role: Role }) {
  return (
    <nav className="tabs" aria-label="Settings">
      {TABS.filter(([, , needs]) => needs === "viewer" || role === "admin").map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === active ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
