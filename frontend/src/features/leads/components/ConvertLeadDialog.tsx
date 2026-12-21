/**
 * Convert a lead into a client (AM): IIN and an optional birth date. The backend creates the client,
 * sets the lead to "won" and links it; the page then shows a link to the new client card.
 */
import { useId, useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { convertLead } from "../../../api/leads";
import type { Lead } from "../../../api/types";
import { useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input } from "../../../ui";
import { isIinShape } from "../leadModel";
import styles from "../leads.module.css";

export type ConvertLeadDialogProps = {
  open: boolean;
  lead: Lead;
  onClose: () => void;
  onConverted: (lead: Lead) => void;
};

export function ConvertLeadDialog({ open, lead, onClose, onConverted }: ConvertLeadDialogProps) {
  const t = useT();
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [iin, setIin] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setIin("");
      setBirthDate("");
      setShowErrors(false);
      setError(null);
    }
  }

  const iinError = showErrors && !isIinShape(iin) ? t("ИИН — 12 цифр", "The IIN is 12 digits") : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isIinShape(iin)) {
      setShowErrors(true);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const converted = await convertLead(lead.id, { iin: iin.trim(), birth_date: birthDate || null });
      setBusy(false);
      onConverted(converted);
    } catch (caught) {
      setBusy(false);
      setError(toApiError(caught));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={t("Перевести в клиенты", "Convert to client")}
      description={t(
        `Будет создан клиент «${lead.name}» с телефоном и почтой из лида; лид перейдёт в стадию «Клиент».`,
        `A client “${lead.name}” is created with the lead’s phone and email; the lead moves to “Won”.`,
      )}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            {t("Отмена", "Cancel")}
          </Button>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            {t("Создать клиента", "Create client")}
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
        <Field label={t("ИИН", "IIN")} required hint={t("12 цифр, контрольная сумма проверяется на сервере", "12 digits; the server checks the checksum")} error={iinError}>
          {(p) => (
            <Input
              {...p}
              ref={inputRef}
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              className="q-num"
              value={iin}
              onChange={(e) => setIin(e.target.value.replace(/\D/g, ""))}
            />
          )}
        </Field>
        <Field label={t("Дата рождения", "Birth date")}>
          {(p) => <Input {...p} type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />}
        </Field>
        {error && <ErrorNotice error={error} title={t("Не удалось перевести", "Could not convert")} />}
      </form>
    </Dialog>
  );
}
