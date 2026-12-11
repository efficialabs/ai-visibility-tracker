"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Arrow } from "./ui";

/** Form submit button that shows progress while a server action runs (live checks can take a while). */
export function SubmitButton({
  children,
  pendingLabel,
  variant = "primary",
  size,
  arrow,
  name,
  value,
  disabled,
  block,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "ghost";
  size?: "sm";
  arrow?: boolean;
  name?: string;
  value?: string;
  disabled?: boolean;
  block?: boolean;
}) {
  const { pending } = useFormStatus();
  const cls = ["btn", variant === "ghost" && "btn--ghost", size === "sm" && "btn--sm", block && "btn--block"].filter(Boolean).join(" ");
  return (
    <button type="submit" className={cls} name={name} value={value} disabled={pending || disabled} aria-busy={pending}>
      {pending ? (pendingLabel ?? "Working…") : children}
      {arrow && !pending && <Arrow />}
    </button>
  );
}
