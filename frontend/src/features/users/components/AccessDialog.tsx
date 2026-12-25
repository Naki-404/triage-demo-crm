/**
 * Hands over access exactly once: a one-time link with which the person sets their own password and, for those who
 * cannot open a link, a temporary password. Both live only in the parent's `handover` state while the dialog is open;
 * they are never logged, put in a toast or stored. Not dismissible: a stray Escape or backdrop click would lose them.
 */
import { useSession, useT } from "../../../app/session";
import { dateTime } from "../../../lib/format";
import { Button, CopyField, Dialog } from "../../../ui";
import styles from "../users.module.css";

export type Handover = { kind: "created" | "reset"; username: string; password: string; link: string; expiresAt: string };

export function AccessDialog({ handover, onClose }: { handover: Handover | null; onClose: () => void }) {
  const t = useT();
  const { lang } = useSession();
  return (
    <Dialog
      open={handover !== null}
      onClose={onClose}
      dismissible={false}
      title={handover?.kind === "reset" ? t("Пароль сброшен", "Password reset") : t("Пользователь создан", "User created")}
      description={t(
        "Отправьте ссылку сотруднику удобным способом. После закрытия окна посмотреть её снова нельзя.",
        "Send the link to the person any way you like. After this window closes it cannot be shown again.",
      )}
      footer={<Button variant="primary" onClick={onClose}>{t("Готово", "Done")}</Button>}
    >
      {handover && (
        <div className={styles.secret}>
          <CopyField
            label={t(`Ссылка для ${handover.username}`, `Link for ${handover.username}`)}
            value={handover.link}
            hint={t(
              `Действует до ${dateTime(handover.expiresAt, lang)} и срабатывает один раз. По ней сотрудник сам задаст пароль и сразу войдёт.`,
              `Works once, until ${dateTime(handover.expiresAt, lang)}. The person sets their own password and is signed in.`,
            )}
          />
          <details className={styles.fallback}>
            <summary>{t("Ссылку открыть не получится? Временный пароль", "Cannot open a link? Temporary password")}</summary>
            <CopyField
              label={t("Временный пароль", "Temporary password")}
              value={handover.password}
              hint={t("При первом входе система попросит заменить его на свой.", "At the first sign-in the system asks to replace it.")}
            />
          </details>
          {handover.kind === "reset" && (
            <p className={styles.secretHint}>{t("Все прежние сеансы пользователя завершены.", "All previous sessions of this user are closed.")}</p>
          )}
        </div>
      )}
    </Dialog>
  );
}
