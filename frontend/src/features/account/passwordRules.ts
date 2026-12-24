/** The rules of services/users.validate_new_password, one by one, so a form can show which are met. */
export const PASSWORD_MIN = 10;

export type PasswordRule = { id: "length" | "mix" | "name"; ok: boolean; text: readonly [string, string] };

export function passwordRules(password: string, username: string): PasswordRule[] {
  const name = username.trim().toLowerCase();
  return [
    { id: "length", ok: password.length >= PASSWORD_MIN, text: [`Не короче ${PASSWORD_MIN} символов`, `At least ${PASSWORD_MIN} characters`] },
    { id: "mix", ok: /[A-Za-z\u0400-\u04FF]/.test(password) && /\d/.test(password), text: ["Есть буква и цифра", "Has a letter and a digit"] },
    // an empty field has not met anything yet
    { id: "name", ok: password !== "" && !(name && password.toLowerCase().includes(name)), text: ["Без вашего логина внутри", "Does not contain your user name"] },
  ];
}

export function rulesMet(rules: readonly PasswordRule[]): boolean {
  return rules.every((r) => r.ok);
}

/** The token from "#token" of a one-time link; null when there is none or it is not one of ours. */
export function linkToken(hash: string): string | null {
  const token = hash.replace(/^#/, "");
  return /^[A-Za-z0-9_-]{20,128}$/.test(token) ? token : null;
}
