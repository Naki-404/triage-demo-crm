/** Create a user, or edit one (contact data, role, discount limit, active). Admin only; the page gates it. */
import { useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { ROLES, type UserAdmin, type UserCreated } from "../../../api/types";
import { createUser, updateUser } from "../../../api/users";
import { ROLE_LABEL } from "../../../app/roles";
import { useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Select } from "../../../ui";
import {
  asRole,
  createBody,
  draftFromUser,
  emptyDraft,
  endsSessions,
  hasErrors,
  patchBody,
  validateDraft,
  type DraftErrors,
  type DraftField,
  type UserDraft,
} from "../userForm";
import styles from "../users.module.css";

export type UserFormTarget = { mode: "create" } | { mode: "edit"; user: UserAdmin };

type Props = {
  target: UserFormTarget | null;
  /** Id of the signed-in admin: their own role and active flag are locked. */
  selfId: number;
  onClose: () => void;
  /** The response goes straight to the one-time password dialog; the caller must not keep it elsewhere. */
  onCreated: (out: UserCreated) => void;
  onSaved: (user: UserAdmin) => void;
};

export function UserFormDialog({ target, selfId, onClose, onCreated, onSaved }: Props) {
  const t = useT();
  const title = target?.mode === "edit" ? t("Изменить пользователя", "Edit user") : t("Новый пользователь", "New user");
  return (
    <Dialog open={target !== null} onClose={onClose} title={title} size="md">
      {target && (
        <UserForm
          key={target.mode === "edit" ? `edit:${target.user.id}` : "create"}
          target={target}
          self={target.mode === "edit" && target.user.id === selfId}
          onCancel={onClose}
          onCreated={onCreated}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}

type FormProps = {
  target: UserFormTarget;
  self: boolean;
  onCancel: () => void;
  onCreated: (out: UserCreated) => void;
  onSaved: (user: UserAdmin) => void;
};

function UserForm({ target, self, onCancel, onCreated, onSaved }: FormProps) {
  const t = useT();
  const [draft, setDraft] = useState<UserDraft>(() => (target.mode === "edit" ? draftFromUser(target.user) : emptyDraft()));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const set = <K extends keyof UserDraft>(key: K, value: UserDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const msg = (field: DraftField) => {
    const pair = errors[field];
    return pair ? t(pair[0], pair[1]) : undefined;
  };
  const willEndSessions = target.mode === "edit" && endsSessions(patchBody(target.user, draft, { self }));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validateDraft(draft, target.mode);
    setErrors(found);
    if (hasErrors(found)) {
      const first = e.currentTarget.querySelector<HTMLElement>("[aria-invalid='true']");
      first?.focus();
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      if (target.mode === "create") {
        onCreated(await createUser(createBody(draft)));
      } else {
        const body = patchBody(target.user, draft, { self });
        onSaved(Object.keys(body).length ? await updateUser(target.user.id, body) : target.user);
      }
    } catch (err) {
      setFailure(toApiError(err));
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      {target.mode === "create" ? (
        <Field label={t("Имя пользователя", "User name")} required error={msg("username")}
          hint={t("Для входа. Латиница, будет приведено к нижнему регистру", "Used to sign in. Latin letters, stored in lower case")}>
          {(p) => <Input {...p} value={draft.username} onChange={(e) => set("username", e.target.value)} autoComplete="off" spellCheck={false} />}
        </Field>
      ) : (
        <dl className={styles.fixed}>
          <dt>{t("Имя пользователя", "User name")}</dt>
          <dd className="q-num">{target.user.username}</dd>
        </dl>
      )}

      <div className={styles.formGrid}>
        <Field label={t("Эл. почта", "E-mail")} required error={msg("email")}>
          {(p) => <Input {...p} type="email" value={draft.email} onChange={(e) => set("email", e.target.value)} autoComplete="off" />}
        </Field>
        <Field label={t("Полное имя", "Full name")} error={msg("full_name")}>
          {(p) => <Input {...p} value={draft.full_name} onChange={(e) => set("full_name", e.target.value)} autoComplete="off" />}
        </Field>
        <Field label={t("Телефон", "Phone")} error={msg("phone")}>
          {(p) => <Input {...p} type="tel" value={draft.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="off" />}
        </Field>
        <Field label={t("Роль", "Role")}
          hint={self ? t("Свою роль здесь изменить нельзя", "You cannot change your own role here") : undefined}>
          {(p) => (
            <Select {...p} value={draft.role} disabled={self} onChange={(e) => set("role", asRole(e.target.value) ?? draft.role)}>
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {t(ROLE_LABEL[role].ru, ROLE_LABEL[role].en)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("Предел скидки, %", "Discount limit, %")} error={msg("max_discount_pct")}
          hint={draft.role === "admin" ? t("У администратора всегда 100 %", "Always 100 % for an administrator") : undefined}>
          {(p) => (
            <Input {...p} inputMode="numeric" className="q-num" disabled={draft.role === "admin"}
              value={draft.role === "admin" ? "100" : draft.max_discount_pct}
              onChange={(e) => set("max_discount_pct", e.target.value)} />
          )}
        </Field>
      </div>

      {target.mode === "edit" && (
        <label className={styles.check}>
          <input type="checkbox" checked={draft.is_active} disabled={self} onChange={(e) => set("is_active", e.target.checked)} />
          <span>
            {t("Активен: может входить в систему", "Active: can sign in")}
            {self && <span className={styles.checkHint}>{t(" (свою учётную запись отключить нельзя)", " (you cannot switch off your own account)")}</span>}
          </span>
        </label>
      )}

      {willEndSessions && (
        <p className={styles.warn}>
          {t("После сохранения все сеансы этого пользователя будут завершены.", "Saving ends every session of this user.")}
        </p>
      )}

      {failure && (
        <ErrorNotice
          error={failure}
          title={failure.status === 409 ? t("Изменение отклонено", "Change refused") : t("Не удалось сохранить", "Could not save")}
        />
      )}

      <div className={styles.formActions}>
        <Button variant="quiet" onClick={onCancel}>
          {t("Отмена", "Cancel")}
        </Button>
        <Button type="submit" variant="primary" busy={busy}>
          {target.mode === "create" ? t("Создать", "Create") : t("Сохранить", "Save")}
        </Button>
      </div>
    </form>
  );
}
