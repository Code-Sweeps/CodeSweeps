// Variable names. Kids name things in words; the name must still be safe in a
// block dropdown and in generated code.

export const MAX_NAME_LENGTH = 24;

/** The robot's own word for an empty room. Never a student's variable. */
const RESERVED = new Set(["nothing"]);

/**
 * Tidy a name as it is typed: "Water Bottle" becomes `water_bottle`. A space
 * at the end stays as an underscore so the next word can follow.
 */
export function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_/, "")
    .slice(0, MAX_NAME_LENGTH);
}

export type NameCheck = { ok: true; name: string } | { ok: false; message: string };

/** Is this (already normalised) name ready to teach? */
export function checkName(typed: string): NameCheck {
  const name = typed.replace(/_+$/, "");
  if (!name) return { ok: false, message: "Type a name for your object first." };
  if (!/[a-z]/.test(name)) return { ok: false, message: "Use at least one letter in the name." };
  if (RESERVED.has(name)) return { ok: false, message: "The robot already uses that word. Pick another name." };
  return { ok: true, name };
}
