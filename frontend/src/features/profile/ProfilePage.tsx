/**
 * /profile (every role): own contact data, password, open sessions and, for admin and manager, the webhook.
 * Endpoints: PATCH /api/auth/me (never with `role`), POST /api/auth/password, GET/DELETE /api/auth/sessions[/{id}],
 * POST /api/auth/me/webhook/test (AM). The page follows no redirect of any kind.
 */
import { roleLabel } from "../../app/roles";
import { useSession, useT, useUser } from "../../app/session";
import { dateTime } from "../../lib/format";
import { PageHeader, Section } from "../../ui";
import { ContactForm } from "./components/ContactForm";
import { PasswordForm } from "./components/PasswordForm";
import { SessionsList } from "./components/SessionsList";
import { WebhookPanel } from "./components/WebhookPanel";
import styles from "./profile.module.css";

export function ProfilePage() {
  const user = useUser();
  const { can, lang } = useSession();
  const t = useT();
  const role = roleLabel(user.role);

  return (
    <>
      <PageHeader
        title={t("Профиль", "Profile")}
        subtitle={user.full_name || user.username}
        meta={
          <>
            {user.username} · {t(role.ru, role.en)}
            {user.last_login_at && <> · {t("последний вход", "last sign-in")} {dateTime(user.last_login_at, lang)}</>}
          </>
        }
      />

      <div className={styles.page}>
        <Section title={t("Контактные данные", "Contact details")}
          aside={t("Роль назначает администратор", "Your role is set by an administrator")}>
          <ContactForm />
        </Section>

        <Section title={t("Пароль", "Password")}>
          <PasswordForm />
        </Section>

        <Section title={t("Сеансы", "Sessions")} aside={t("Где выполнен вход в вашу учётную запись", "Where your account is signed in")}>
          <SessionsList />
        </Section>

        {can("profile.webhook_test") && (
          <Section title={t("Вебхук", "Webhook")}>
            <WebhookPanel />
          </Section>
        )}
      </div>
    </>
  );
}
