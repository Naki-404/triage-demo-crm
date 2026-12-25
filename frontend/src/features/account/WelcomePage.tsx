/**
 * /welcome#token: a one-time link from an administrator (invitation or password reset). The token comes in the
 * URL fragment, which the browser does not send to the server, and leaves the address bar as soon as it is read.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { checkAccountLink, consumeAccountLink } from "../../api/auth";
import { AuthFrame } from "../../app/AuthFrame";
import { useSession, useT } from "../../app/session";
import { dateTime } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { Button, ErrorNotice } from "../../ui";
import styles from "./account.module.css";
import { NewPasswordForm } from "./NewPasswordForm";
import { linkToken } from "./passwordRules";

export function WelcomePage() {
  const { setUser, user, lang } = useSession();
  const t = useT();
  const navigate = useNavigate();
  const [token] = useState(() => linkToken(window.location.hash));
  const link = useResource((signal) => checkAccountLink(token ?? "", { signal }), [token], token !== null);

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);

  const home = <Button onClick={() => navigate("/", { replace: true })}>{user ? t("На главную", "Home") : t("Ко входу", "To sign-in")}</Button>;

  if (link.status === "error" && link.error.status !== 410) {
    return (
      <AuthFrame title={t("Доступ к CRM", "Access to the CRM")}>
        <ErrorNotice error={link.error} title={t("Ссылку не удалось проверить", "The link could not be checked")} />
        <Button onClick={link.reload}>{t("Повторить", "Try again")}</Button>
      </AuthFrame>
    );
  }
  if (token === null || link.status === "error") {
    return (
      <AuthFrame title={t("Ссылка не действует", "This link does not work")}>
        <p className={styles.text}>
          {t(
            "Она уже использована, устарела или заменена новой. Попросите администратора прислать другую.",
            "It has been used, has expired or was replaced by a newer one. Ask an administrator for another.",
          )}
        </p>
        {home}
      </AuthFrame>
    );
  }
  if (!link.data) {
    return (
      <AuthFrame title={t("Доступ к CRM", "Access to the CRM")}>
        <p role="status" className={styles.text}>{t("Проверяем ссылку", "Checking the link")}</p>
      </AuthFrame>
    );
  }

  const info = link.data;
  return (
    <AuthFrame
      title={info.purpose === "invite" ? t("Добро пожаловать", "Welcome") : t("Новый пароль", "New password")}
      subtitle={info.full_name || undefined}
    >
      <p className={styles.text}>
        {t("Ваш логин", "Your user name")} <span className="q-num">{info.username}</span>.{" "}
        {t(`Задайте пароль до ${dateTime(info.expires_at, lang)}: ссылка сработает один раз.`, `Set a password before ${dateTime(info.expires_at, lang)}; the link works once.`)}
      </p>
      <NewPasswordForm
        username={info.username}
        submitLabel={t("Сохранить и войти", "Save and sign in")}
        onSubmit={async (password) => {
          setUser(await consumeAccountLink(token, password));
          navigate("/", { replace: true });
        }}
      />
    </AuthFrame>
  );
}
