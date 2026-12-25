/**
 * Pure helpers for the user administration screen: the create / edit draft,
 * client-side checks that mirror the backend (routers/users.py, services/users.py) and request bodies.
 */
import type { Role, UserAdmin, UserAdminPatch, UserCreate } from "../../api/types";

/** A <select> value back to a Role; null for anything else. */
export function asRole(value: string): Role | null {
  return value === "admin" || value === "manager" || value === "viewer" ? value : null;
}

/** Same rule as USERNAME_RE in services/users.py, applied to the trimmed, lower-cased name. */
const USERNAME_RE = /^[a-z][a-z0-9_.-]{2,31}$/;
/** A light check only; the server (EmailStr) has the final word. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What the create / edit form holds; text inputs stay strings until the body is built. */
export type UserDraft = {
  username: string;
  email: string;
  full_name: string;
  phone: string;
  role: Role;
  max_discount_pct: string;
  is_active: boolean;
};

export type DraftField = "username" | "email" | "full_name" | "phone" | "max_discount_pct";
/** Field -> [ru, en] message. */
export type DraftErrors = Partial<Record<DraftField, readonly [string, string]>>;

export function emptyDraft(): UserDraft {
  return { username: "", email: "", full_name: "", phone: "", role: "manager", max_discount_pct: "10", is_active: true };
}

export function draftFromUser(user: UserAdmin): UserDraft {
  return {
    username: user.username,
    email: user.email,
    full_name: user.full_name ?? "",
    phone: user.phone ?? "",
    role: user.role,
    max_discount_pct: String(user.max_discount_pct),
    is_active: user.is_active,
  };
}

function discountOf(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  return n >= 0 && n <= 100 ? n : null;
}

/** Errors keyed by field; empty object when the draft can be sent. `mode` decides whether the user name is checked. */
export function validateDraft(draft: UserDraft, mode: "create" | "edit"): DraftErrors {
  const errors: DraftErrors = {};
  if (mode === "create" && !USERNAME_RE.test(draft.username.trim().toLowerCase())) {
    errors.username = ["3–32 символа: латинские буквы, цифры, «.», «_», «-»; первая — буква", "3–32 characters: latin letters, digits, . _ -, starting with a letter"];
  }
  if (!EMAIL_RE.test(draft.email.trim())) errors.email = ["Укажите адрес электронной почты", "Enter an e-mail address"];
  if (draft.full_name.trim().length > 128) errors.full_name = ["Не длиннее 128 символов", "At most 128 characters"];
  if (draft.phone.trim().length > 32) errors.phone = ["Не длиннее 32 символов", "At most 32 characters"];
  if (draft.role !== "admin" && discountOf(draft.max_discount_pct) === null) {
    errors.max_discount_pct = ["Целое число от 0 до 100", "A whole number from 0 to 100"];
  }
  return errors;
}

export function hasErrors(errors: DraftErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** POST /api/users body. An admin always gets 100 % on the server, so the discount is not sent for admins. */
export function createBody(draft: UserDraft): UserCreate {
  const body: UserCreate = { username: draft.username.trim().toLowerCase(), email: draft.email.trim(), role: draft.role };
  const fullName = draft.full_name.trim();
  const phone = draft.phone.trim();
  if (fullName) body.full_name = fullName;
  if (phone) body.phone = phone;
  if (draft.role !== "admin") body.max_discount_pct = discountOf(draft.max_discount_pct) ?? 10;
  return body;
}

/**
 * PATCH /api/users/{id} body with only the fields that changed. For the signed-in admin's own row,
 * `role` and `is_active` are never sent: the screen does not let an admin demote or lock themself out.
 */
export function patchBody(original: UserAdmin, draft: UserDraft, opts: { self: boolean }): UserAdminPatch {
  const body: UserAdminPatch = {};
  const email = draft.email.trim();
  if (email !== original.email) body.email = email;
  const fullName = draft.full_name.trim() || null;
  if (fullName !== (original.full_name ?? null)) body.full_name = fullName;
  const phone = draft.phone.trim() || null;
  if (phone !== (original.phone ?? null)) body.phone = phone;
  if (!opts.self) {
    if (draft.role !== original.role) body.role = draft.role;
    if (draft.is_active !== original.is_active) body.is_active = draft.is_active;
  }
  const role = body.role ?? original.role;
  if (role !== "admin") {
    const discount = discountOf(draft.max_discount_pct);
    if (discount !== null && discount !== original.max_discount_pct) body.max_discount_pct = discount;
  }
  return body;
}

/** Changing the role or switching a user off ends all of their sessions on the server. */
export function endsSessions(body: UserAdminPatch): boolean {
  return body.role !== undefined || body.is_active === false;
}

/** Case-insensitive match on user name, full name and e-mail for the list filter. */
export function matchesUser(user: Pick<UserAdmin, "username" | "full_name" | "email">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [user.username, user.full_name ?? "", user.email].some((v) => v.toLowerCase().includes(q));
}
