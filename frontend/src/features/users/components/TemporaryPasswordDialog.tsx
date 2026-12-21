/**
 * Shows a temporary password exactly once. The password lives only in the parent's `secret` state
 * while this dialog is open; closing the dialog clears it. It is never logged, put in a toast or stored.
 * Not dismissible: a stray Escape or backdrop click would lose the password, so only Done (or the X) closes it.
 */
import { useState } from "react";
import { useT } from "../../../app/session";
import { Button, Dialog } from "../../../ui";
import styles from "../users.module.css";

export type TemporarySecret = { kind: "created" | "reset"; username: string; password: string };

export function TemporaryPasswordDialog({ secret, onClose }: { secret: TemporarySecret | null; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog
      open={secret !== null}
      onClose={onClose}
      size="sm"
      dismissible={false}
      title={secret?.kind === "reset" ? t("Пароль сброшен", "Password reset") : t("Пользователь создан", "User created")}
      description={t(
        "Временный пароль показан один раз. Передайте его пользователю лично; после закрытия окна его нельзя будет посмотреть снова.",
        "The temporary password is shown once. Hand it to the user in person; after this window closes it cannot be shown again.",
      )}
      footer={
        <Button variant="primary" onClick={onClose}>
          {t("Готово", "Done")}
        </Button>
      }
    >
      {/* keyed by user + kind so the "copied" mark starts fresh for every password */}
      {secret && <SecretBody key={`${secret.kind}:${secret.username}`} secret={secret} />}
    </Dialog>
  );
}

function SecretBody({ secret }: { secret: TemporarySecret }) {
  const t = useT();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(secret.password);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  return (
    <div className={styles.secret}>
      <dl className={styles.secretMeta}>
        <dt>{t("Пользователь", "User")}</dt>
        <dd className="q-num">{secret.username}</dd>
      </dl>
      <p className={styles.secretLabel}>{t("Временный пароль", "Temporary password")}</p>
      <div className={styles.secretRow}>
        <code className={styles.secretValue}>{secret.password}</code>
        <Button size="sm" onClick={() => void onCopy()}>
          {t("Копировать", "Copy")}
        </Button>
      </div>
      <p role="status" className={styles.secretStatus}>
        {copy === "copied" && t("Скопировано в буфер обмена", "Copied to the clipboard")}
        {copy === "failed" && t("Не удалось скопировать: выделите пароль и нажмите Ctrl+C", "Could not copy: select the password and press Ctrl+C")}
      </p>
      <p className={styles.secretHint}>
        {secret.kind === "reset"
          ? t(
              "Все прежние сеансы пользователя завершены. После входа попросите его сменить пароль в профиле.",
              "All previous sessions of this user are closed. Ask them to change the password in their profile after signing in.",
            )
          : t("После первого входа попросите сменить пароль в профиле.", "Ask them to change the password in their profile after the first sign-in.")}
      </p>
    </div>
  );
}
