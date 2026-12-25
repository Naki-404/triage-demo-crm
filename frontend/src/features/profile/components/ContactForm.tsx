/** Own contact data: PATCH /api/auth/me through updateProfile(), which never sends `role`. */
import { useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { updateProfile } from "../../../api/auth";
import { useSession, useT, useUser } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, ErrorNotice, Field, Input, useToast } from "../../../ui";
import { profileChanges, profileDraft, validateProfile, type ProfileDraft, type ProfileErrors } from "../profileForm";
import styles from "../profile.module.css";

export function ContactForm() {
  const user = useUser();
  const { setUser } = useSession();
  const t = useT();
  const toast = useToast();
  const [draft, setDraft] = useState<ProfileDraft>(() => profileDraft(user));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const changes = profileChanges(user, draft);
  const dirty = Object.keys(changes).length > 0;
  const set = (key: keyof ProfileDraft, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const msg = (key: keyof ProfileDraft) => {
    const pair = errors[key];
    return pair ? t(pair[0], pair[1]) : undefined;
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validateProfile(draft);
    setErrors(found);
    if (Object.keys(found).length) {
      e.currentTarget.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }
    if (!dirty) return;
    setBusy(true);
    setFailure(null);
    try {
      const next = await updateProfile(changes);
      setUser(next);
      setDraft(profileDraft(next));
      toast({ tone: "ok", text: t("Профиль сохранён", "Profile saved") });
    } catch (err) {
      setFailure(toApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      <div className={styles.grid}>
        <Field label={t("Полное имя", "Full name")} error={msg("full_name")}>
          {(p) => <Input {...p} value={draft.full_name} onChange={(e) => set("full_name", e.target.value)} autoComplete="name" />}
        </Field>
        <Field label={t("Эл. почта", "E-mail")} required error={msg("email")}>
          {(p) => <Input {...p} type="email" value={draft.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" />}
        </Field>
        <Field label={t("Телефон", "Phone")} error={msg("phone")}>
          {(p) => <Input {...p} type="tel" value={draft.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" />}
        </Field>
      </div>
      {failure && <ErrorNotice error={failure} title={t("Не удалось сохранить", "Could not save")} />}
      <div className={styles.actions}>
        <Button type="submit" variant="primary" busy={busy} disabled={!dirty}>
          {t("Сохранить", "Save")}
        </Button>
        {dirty && (
          <Button variant="quiet" onClick={() => { setDraft(profileDraft(user)); setErrors({}); }}>
            {t("Отменить изменения", "Discard changes")}
          </Button>
        )}
      </div>
    </form>
  );
}
