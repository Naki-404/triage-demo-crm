import { useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { createClient } from "../../../api/customers";
import type { Client } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { shortDate } from "../../../lib/format";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input } from "../../../ui";
import styles from "../clients.module.css";
import { checkIin, iinProblemText } from "../iin";
import { issueFor } from "../labels";

type Props = { open: boolean; onClose: () => void; onCreated: (client: Client) => void };

/** "New client" dialog (AM). The form mounts on open, so every opening starts empty. */
export function ClientCreateDialog({ open, onClose, onCreated }: Props) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t("Новый клиент", "New client")}>
      <ClientCreateForm onCancel={onClose} onCreated={onCreated} />
    </Dialog>
  );
}

function ClientCreateForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (client: Client) => void }) {
  const { lang } = useSession();
  const t = useT();
  const [name, setName] = useState("");
  const [iin, setIin] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [iinTouched, setIinTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const iinRef = useRef<HTMLInputElement>(null);

  const iinCheck = checkIin(iin);
  const iinError = iinTouched && !iinCheck.ok ? iinProblemText(iinCheck.problem, lang) : issueFor(error, "iin");
  const [submitted, setSubmitted] = useState(false);
  const nameError = submitted && !name.trim() ? t("Укажите ФИО", "Enter the full name") : issueFor(error, "name");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim()) {
      nameRef.current?.focus();
      return;
    }
    if (!iinCheck.ok) {
      setIinTouched(true);
      iinRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      const client = await createClient({ name: name.trim(), iin, phone: phone.trim() || undefined, email: email.trim() || undefined });
      onCreated(client);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <Field label={t("ФИО", "Full name")} required error={nameError}>
        {(p) => <Input {...p} ref={nameRef} value={name} maxLength={255} autoComplete="off" disabled={pending} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field
        label={t("ИИН", "IIN")}
        required
        error={iinError}
        hint={iinCheck.ok ? `${t("Дата рождения по ИИН", "Birth date from the IIN")}: ${shortDate(iinCheck.birthDate, lang)}` : t("12 цифр", "12 digits")}
      >
        {(p) => (
          <Input
            {...p}
            ref={iinRef}
            value={iin}
            inputMode="numeric"
            maxLength={12}
            autoComplete="off"
            className={styles.mono}
            disabled={pending}
            onChange={(e) => setIin(e.target.value)}
            onBlur={() => setIinTouched(iin.length > 0)}
          />
        )}
      </Field>
      <div className={styles.formRow}>
        <Field label={t("Телефон", "Phone")} error={issueFor(error, "phone")}>
          {(p) => <Input {...p} type="tel" value={phone} maxLength={32} autoComplete="off" disabled={pending} onChange={(e) => setPhone(e.target.value)} />}
        </Field>
        <Field label="Email" error={issueFor(error, "email")}>
          {(p) => <Input {...p} type="email" value={email} autoComplete="off" disabled={pending} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
      </div>
      {error && <ErrorNotice error={error} title={t("Клиент не создан", "The client was not created")} />}
      <div className={styles.formActions}>
        <Button onClick={onCancel} disabled={pending}>
          {t("Отмена", "Cancel")}
        </Button>
        <Button type="submit" variant="primary" busy={pending}>
          {t("Создать", "Create")}
        </Button>
      </div>
    </form>
  );
}
