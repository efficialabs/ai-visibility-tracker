"use client";

import { useId, useState } from "react";

/** Password input with show/hide and, for admins setting temporary passwords, a generator. */
export function PasswordField({
  name,
  label,
  hint,
  autoComplete = "new-password",
  generate,
  minLength = 10,
  required = true,
}: {
  name: string;
  label: string;
  hint?: string;
  autoComplete?: string;
  generate?: boolean;
  minLength?: number;
  required?: boolean;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const make = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    setValue(btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
    setShown(true);
  };
  return (
    <div className="field">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <span className="password-field">
        <input
          id={id}
          type={shown ? "text" : "password"}
          name={name}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete={autoComplete}
          minLength={minLength}
          required={required}
          spellCheck={false}
        />
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShown((s) => !s)} aria-label={shown ? `Hide ${label}` : `Show ${label}`}>
          {shown ? "Hide" : "Show"}
        </button>
        {generate && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={make}>
            Generate
          </button>
        )}
      </span>
      {hint && <small>{hint}</small>}
    </div>
  );
}
