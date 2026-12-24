/** New password twice, with the server's rules ticked off while typing. Used by the one-time link and the forced change. */
import { useState, type FormEvent, type ReactNode } from "react";
import type { ApiError } from "../../api/client";
import { useT } from "../../app/session";
import { toApiError } from "../../lib/useResource";
import { Button, ErrorNotice, Field, PasswordInput } from "../../ui";
import styles from "./account.module.css";
import { passwordRules, rulesMet } from "./passwordRules";

type Props = {
  username: string;
  submitLabel: string;
  /** Resolves when the password is saved; the form is unmounted by the caller then. */
  onSubmit: (password: string) => Promise<void>;
  children?: ReactNode;
};

export function NewPasswordForm({ username, submitLabel, onSubmit, children }: Props) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const rules = passwordRules(password, username);
  const weak = !rulesMet(rules);
  const differs = password !== repeat;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    setFailure(null);
    if (weak || differs) {
      e.currentTarget.querySelector<HTMLInputElement>(weak ? "[data-field=password]" : "[data-field=repeat]")?.focus();
      return;
    }
    setBusy(true);
    try {
      await onSubmit(password);
    } catch (err) {
      setFailure(toApiError(err));
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      {/* hidden user name helps password managers file the new password under the right account */}
      <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
      <Field label={t("Новый пароль", "New password")} error={tried && weak ? t("Пароль ещё не подходит под правила", "The password does not meet the rules yet") : undefined}>
        {(p) => <PasswordInput {...p} data-field="password" value={password} maxLength={128} autoComplete="new-password" autoFocus onChange={(e) => setPassword(e.target.value)} />}
      </Field>
      <ul className={styles.rules} aria-label={t("Правила пароля", "Password rules")}>
        {rules.map((rule) => (
          <li key={rule.id} data-ok={rule.ok}>
            {t(rule.text[0], rule.text[1])}
            <span className="q-sr-only">{rule.ok ? t(": выполнено", ": met") : t(": не выполнено", ": not met")}</span>
          </li>
        ))}
      </ul>
      <Field label={t("Ещё раз", "Repeat it")} error={tried && !weak && differs ? t("Пароли не совпадают", "The passwords do not match") : undefined}>
        {(p) => <PasswordInput {...p} data-field="repeat" value={repeat} maxLength={128} autoComplete="new-password" onChange={(e) => setRepeat(e.target.value)} />}
      </Field>
      {failure && <ErrorNotice error={failure} title={t("Пароль не сохранён", "The password was not saved")} />}
      <Button type="submit" variant="primary" busy={busy} className={styles.submit}>{submitLabel}</Button>
      {children}
    </form>
  );
}
