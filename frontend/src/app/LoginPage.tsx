/**
 * Sign-in screen. After a successful login the session switches to the Shell at the current URL;
 * no `next` parameter is sent and no redirect header is read.
 */
import { useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import * as authApi from "../api/auth";
import { toApiError } from "../lib/useResource";
import { Button, ErrorNotice, Field, Input } from "../ui";
import styles from "./LoginPage.module.css";
import { LangToggle, ThemeToggle } from "./Preferences";
import { useSession, useT } from "./session";

export function LoginPage() {
  const { company, setUser } = useSession();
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
      setUser(await authApi.login(username, password));
    } catch (err) {
      const apiErr = toApiError(err);
      // the backend says "Invalid credentials" for wrong and locked accounts alike; keep it that vague
      setError(apiErr.status === 401 ? new ApiError(401, t("Неверный логин или пароль", "Wrong username or password"), apiErr.requestId) : apiErr);
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.ledger} aria-hidden="true">
        <div className={styles.ledgerText}>
          <p className={styles.mark}>Qazaq CRM</p>
          <p className={styles.tagline}>{t("Клиенты, договоры и оплаты в тенге", "Clients, contracts and payments in tenge")}</p>
        </div>
      </section>

      <main className={styles.formSide}>
        <div className={styles.corner}>
          <LangToggle />
          <ThemeToggle />
        </div>
        <form className={styles.form} onSubmit={submit}>
          <h1 className={styles.title}>{t("Вход", "Sign in")}</h1>
          <p className={styles.company}>{company}</p>
          <Field label={t("Логин", "Username")} required>
            {(p) => <Input {...p} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} />}
          </Field>
          <Field label={t("Пароль", "Password")} required>
            {(p) => <Input {...p} name="password" type="password" autoComplete="current-password" maxLength={128} />}
          </Field>
          {error && <ErrorNotice error={error} title={t("Не удалось войти", "Sign-in failed")} />}
          <Button type="submit" variant="primary" busy={busy} className={styles.submit}>
            {busy ? t("Входим", "Signing in") : t("Войти", "Sign in")}
          </Button>
        </form>
      </main>
    </div>
  );
}
