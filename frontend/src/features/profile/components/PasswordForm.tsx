/** POST /api/auth/password. A wrong current password is a 403 from the server and is shown as such. */
import { useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { changePassword } from "../../../api/auth";
import { useT, useUser } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, ErrorNotice, Field, PasswordInput, useToast } from "../../../ui";
import { PASSWORD_MIN, passwordProblem, type PasswordField, type PasswordProblem } from "../profileForm";
import styles from "../profile.module.css";

export function PasswordForm() {
  const user = useUser();
  const t = useT();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [problem, setProblem] = useState<PasswordProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const err = (field: PasswordField) => (problem?.field === field ? t(problem.text[0], problem.text[1]) : undefined);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = passwordProblem({ current, next, confirm }, user.username);
    setProblem(found);
    if (found) {
      e.currentTarget.querySelector<HTMLElement>(`[data-field="${found.field}"]`)?.focus();
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await changePassword({ current_password: current, new_password: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      toast({ tone: "ok", text: t("Пароль изменён, на других устройствах выполнен выход", "Password changed; other devices are signed out") });
    } catch (caught) {
      setFailure(toApiError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      {/* hidden user name helps password managers file the new password under the right account */}
      <input type="text" name="username" value={user.username} autoComplete="username" readOnly hidden />
      <div className={styles.grid}>
        <Field label={t("Текущий пароль", "Current password")} required error={err("current")}>
          {(p) => <PasswordInput {...p} data-field="current" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />}
        </Field>
        <Field label={t("Новый пароль", "New password")} required error={err("next")}
          hint={t(`Не короче ${PASSWORD_MIN} символов, буква и цифра, без имени пользователя`, `At least ${PASSWORD_MIN} characters, a letter and a digit, not the user name`)}>
          {(p) => <PasswordInput {...p} data-field="next" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />}
        </Field>
        <Field label={t("Повторите новый пароль", "Repeat the new password")} required error={err("confirm")}>
          {(p) => <PasswordInput {...p} data-field="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />}
        </Field>
      </div>
      {failure && (
        <ErrorNotice
          error={failure}
          title={failure.status === 403 ? t("Текущий пароль неверен", "The current password is wrong") : t("Пароль не изменён", "Password not changed")}
        />
      )}
      <div className={styles.actions}>
        <Button type="submit" variant="primary" busy={busy}>
          {t("Сменить пароль", "Change password")}
        </Button>
      </div>
    </form>
  );
}
