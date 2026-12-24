import { useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { updateClient } from "../../../api/customers";
import type { Client } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { phone, shortDate } from "../../../lib/format";
import { toApiError } from "../../../lib/useResource";
import { Button, CopyValue, Dialog, ErrorNotice, Field, Input, Section, useToast } from "../../../ui";
import styles from "../clients.module.css";
import { clientPatch, draftOf, issueFor, type ClientDraft } from "../labels";

type Props = { client: Client; onSaved: () => void };

/** Profile facts; "Edit" for clients.write. The IIN is shown in full here and is not editable. */
export function ProfilePanel({ client, onSaved }: Props) {
  const { lang, can } = useSession();
  const t = useT();
  const [editing, setEditing] = useState(false);

  return (
    <Section
      title={t("Профиль", "Profile")}
      aside={
        can("clients.write") && (
          <Button size="sm" variant="quiet" onClick={() => setEditing(true)}>
            {t("Изменить", "Edit")}
          </Button>
        )
      }
    >
      <dl className={styles.profile}>
        <dt>{t("ИИН", "IIN")}</dt>
        <dd><CopyValue value={client.iin} /></dd>
        <dt>{t("Дата рождения", "Birth date")}</dt>
        <dd>{shortDate(client.birth_date, lang)}</dd>
        <dt>{t("Телефон", "Phone")}</dt>
        <dd className={styles.mono}>{phone(client.phone)}</dd>
        <dt>Email</dt>
        <dd>{client.email || "—"}</dd>
        <dt>{t("Обновлён", "Updated")}</dt>
        <dd>{shortDate(client.updated_at, lang)}</dd>
      </dl>
      {can("clients.write") && (
        <Dialog open={editing} onClose={() => setEditing(false)} title={t("Профиль клиента", "Client profile")} description={client.name}>
          <EditForm
            client={client}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              onSaved();
            }}
          />
        </Dialog>
      )}
    </Section>
  );
}

function EditForm({ client, onCancel, onSaved }: { client: Client; onCancel: () => void; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [draft, setDraft] = useState<ClientDraft>(() => draftOf(client));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const set = (key: keyof ClientDraft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const nameError = submitted && !draft.name.trim() ? t("Укажите ФИО", "Enter the full name") : issueFor(error, "name");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!draft.name.trim()) return;
    const body = clientPatch(client, draft);
    if (Object.keys(body).length === 0) {
      onCancel();
      return;
    }
    setPending(true);
    setError(null);
    try {
      await updateClient(client.id, body);
      toast({ tone: "ok", text: t("Профиль сохранён", "Profile saved") });
      onSaved();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <Field label={t("ФИО", "Full name")} required error={nameError}>
        {(p) => <Input {...p} value={draft.name} maxLength={255} disabled={pending} onChange={(e) => set("name")(e.target.value)} />}
      </Field>
      <div className={styles.formRow}>
        <Field label={t("Телефон", "Phone")} error={issueFor(error, "phone")}>
          {(p) => <Input {...p} type="tel" value={draft.phone} maxLength={32} disabled={pending} onChange={(e) => set("phone")(e.target.value)} />}
        </Field>
        <Field label="Email" error={issueFor(error, "email")}>
          {(p) => <Input {...p} type="email" value={draft.email} disabled={pending} onChange={(e) => set("email")(e.target.value)} />}
        </Field>
      </div>
      <Field label={t("Дата рождения", "Birth date")} error={issueFor(error, "birth_date")}>
        {(p) => <Input {...p} type="date" value={draft.birth_date} disabled={pending} onChange={(e) => set("birth_date")(e.target.value)} />}
      </Field>
      {error && <ErrorNotice error={error} title={t("Профиль не сохранён", "The profile was not saved")} />}
      <div className={styles.formActions}>
        <Button onClick={onCancel} disabled={pending}>
          {t("Отмена", "Cancel")}
        </Button>
        <Button type="submit" variant="primary" busy={pending}>
          {t("Сохранить", "Save")}
        </Button>
      </div>
    </form>
  );
}
