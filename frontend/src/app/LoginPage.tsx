/**
 * Sign-in screen. After a successful login the session switches to the Shell at the current URL, so a person
 * whose session ended comes back to the page they were on; no `next` parameter is sent and no redirect header is read.
 */
import { useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import * as authApi from "../api/auth";
import { toApiError } from "../lib/useResource";
import { Button, ErrorNotice, Field, Input, PasswordInput } from "../ui";
import { AuthFrame } from "./AuthFrame";
import styles from "./LoginPage.module.css";
import { useSession, useT } from "./session";

export function LoginPage() {
  const { setUser, ended } = useSession();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError(null);
    try {
      setUser(await authApi.login(username, password, form.get("remember") === "on"));
    } catch (err) {
      const apiErr = toApiError(err);
      // the backend says "Invalid credentials" for wrong and locked accounts alike; keep it that vague
      const text = t(
        "Неверный логин или пароль. После пяти ошибок подряд вход закрывается на 15 минут.",
        "Wrong user name or password. After five wrong attempts in a row sign-in pauses for 15 minutes.",
      );
      setError(apiErr.status === 401 ? new ApiError(401, text, apiErr.requestId) : apiErr);
      setBusy(false);
    }
  }

  return (
    <AuthFrame title={t("Вход", "Sign in")}>
      <form className={styles.fields} onSubmit={submit}>
        {ended && !error && (
          <p role="status" className={styles.note}>
            {t("Сеанс закончился. Войдите снова, и вы вернётесь на ту же страницу.", "Your session has ended. Sign in again to return to the same page.")}
          </p>
        )}
        <Field label={t("Логин или эл. почта", "User name or e-mail")}>
          {(p) => <Input {...p} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} required autoFocus />}
        </Field>
        <Field label={t("Пароль", "Password")}>
          {(p) => <PasswordInput {...p} name="password" autoComplete="current-password" maxLength={128} required />}
        </Field>
        <label className={styles.remember}>
          <input type="checkbox" name="remember" />
          <span>{t("Не выходить 30 дней на этом устройстве", "Keep me signed in on this device for 30 days")}</span>
        </label>
        {error && <ErrorNotice error={error} title={t("Не удалось войти", "Sign-in failed")} />}
        <Button type="submit" variant="primary" busy={busy} className={styles.submit}>
          {busy ? t("Входим", "Signing in") : t("Войти", "Sign in")}
        </Button>
        <p className={styles.help}>
          {t(
            "Забыли пароль или ещё нет доступа? Администратор пришлёт ссылку, по которой вы сами зададите пароль.",
            "Forgot the password or have no access yet? An administrator sends you a link to set your own password.",
          )}
        </p>
      </form>
    </AuthFrame>
  );
}
