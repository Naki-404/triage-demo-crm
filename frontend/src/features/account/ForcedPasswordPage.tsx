/** Shown instead of the Shell while the account still has the temporary password an administrator handed over. */
import { changePassword } from "../../api/auth";
import { AuthFrame } from "../../app/AuthFrame";
import { useSession, useT, useUser } from "../../app/session";
import { Button } from "../../ui";
import styles from "./account.module.css";
import { NewPasswordForm } from "./NewPasswordForm";

export function ForcedPasswordPage() {
  const user = useUser();
  const { setUser, signOut } = useSession();
  const t = useT();
  return (
    <AuthFrame title={t("Придумайте свой пароль", "Choose your own password")} subtitle={user.full_name || user.username}>
      <p className={styles.text}>
        {t("Вы вошли с временным паролем. Замените его, и откроется рабочий стол.", "You signed in with a temporary password. Replace it to open the desk.")}
      </p>
      <NewPasswordForm
        username={user.username}
        submitLabel={t("Сохранить и продолжить", "Save and continue")}
        onSubmit={async (password) => {
          await changePassword({ new_password: password });
          setUser({ ...user, must_change_password: false });
        }}
      >
        <Button variant="quiet" onClick={() => void signOut()}>{t("Выйти", "Log out")}</Button>
      </NewPasswordForm>
    </AuthFrame>
  );
}
