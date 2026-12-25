/**
 * Pure helpers for the profile screen. The PATCH body is built here from the changed fields and then
 * goes through api/auth.updateProfile(), whose profileBody() copies only email, phone, full_name and
 * webhook_url: `role` cannot reach /api/auth/me from this screen.
 */
import type { ProfilePatch, User } from "../../api/types";
import { PASSWORD_MIN } from "../account/passwordRules";

export type ProfileDraft = { email: string; full_name: string; phone: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function profileDraft(user: User): ProfileDraft {
  return { email: user.email, full_name: user.full_name ?? "", phone: user.phone ?? "" };
}

export type ProfileErrors = Partial<Record<keyof ProfileDraft, readonly [string, string]>>;

export function validateProfile(draft: ProfileDraft): ProfileErrors {
  const errors: ProfileErrors = {};
  if (!EMAIL_RE.test(draft.email.trim())) errors.email = ["Укажите адрес электронной почты", "Enter an e-mail address"];
  if (draft.full_name.trim().length > 128) errors.full_name = ["Не длиннее 128 символов", "At most 128 characters"];
  if (draft.phone.trim().length > 32) errors.phone = ["Не длиннее 32 символов", "At most 32 characters"];
  return errors;
}

/** Only the contact fields that changed; an empty object means there is nothing to save. */
export function profileChanges(user: User, draft: ProfileDraft): ProfilePatch {
  const out: ProfilePatch = {};
  const email = draft.email.trim();
  if (email !== user.email) out.email = email;
  const fullName = draft.full_name.trim() || null;
  if (fullName !== (user.full_name ?? null)) out.full_name = fullName;
  const phone = draft.phone.trim() || null;
  if (phone !== (user.phone ?? null)) out.phone = phone;
  return out;
}

/**
 * The webhook URL is checked by the server only (its rules depend on the stand state), so the SPA
 * does not second-guess it; an empty field clears the webhook.
 */
export function webhookChange(user: User, raw: string): ProfilePatch | null {
  const next = raw.trim() || null;
  return next === (user.webhook_url ?? null) ? null : { webhook_url: next };
}

export { PASSWORD_MIN };

export type PasswordField = "current" | "next" | "confirm";
export type PasswordProblem = { field: PasswordField; text: readonly [string, string] };

/** Same rules as services/users.validate_new_password, plus the confirmation; null when fine. */
export function passwordProblem(input: Record<PasswordField, string>, username: string): PasswordProblem | null {
  if (!input.current) return { field: "current", text: ["Введите текущий пароль", "Enter the current password"] };
  if (input.next.length < PASSWORD_MIN) {
    return { field: "next", text: [`Не короче ${PASSWORD_MIN} символов`, `At least ${PASSWORD_MIN} characters`] };
  }
  if (!/[A-Za-z\u0400-\u04FF]/.test(input.next) || !/\d/.test(input.next)) {
    return { field: "next", text: ["Нужны буква и цифра", "Needs a letter and a digit"] };
  }
  if (username && input.next.toLowerCase().includes(username.toLowerCase())) {
    return { field: "next", text: ["Не должен содержать имя пользователя", "Must not contain the user name"] };
  }
  if (input.next !== input.confirm) return { field: "confirm", text: ["Пароли не совпадают", "The passwords do not match"] };
  return null;
}

const BROWSERS: readonly (readonly [name: string, re: RegExp])[] = [
  ["Edge", /Edg\/(\d+)/],
  ["Firefox", /Firefox\/(\d+)/],
  ["Chrome", /Chrome\/(\d+)/],
  ["Safari", /Version\/(\d+).*Safari/],
];
const SYSTEMS: readonly (readonly [name: string, re: RegExp])[] = [
  ["Windows", /Windows/],
  ["Android", /Android/],
  ["iOS", /iPhone|iPad/],
  ["macOS", /Mac OS X/],
  ["Linux", /Linux/],
];

/** "Chrome 131 · Windows" from a user agent; a shortened raw string when nothing is recognised. */
export function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return "—";
  let browser: string | null = null;
  for (const [name, re] of BROWSERS) {
    const m = re.exec(userAgent);
    if (m) {
      browser = `${name} ${m[1] ?? ""}`.trim();
      break;
    }
  }
  const os = SYSTEMS.find(([, re]) => re.test(userAgent))?.[0] ?? null;
  if (!browser && !os) return userAgent.length > 60 ? `${userAgent.slice(0, 57)}…` : userAgent;
  return [browser, os].filter(Boolean).join(" · ");
}
