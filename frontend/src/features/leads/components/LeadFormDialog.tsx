/** Create or edit a lead (AM). Courses load only while the dialog is open; sources feed a datalist. */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { listCourses } from "../../../api/commerce";
import { createLead, updateLead } from "../../../api/leads";
import type { Lead } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { tr } from "../../../lib/format";
import { toApiError, useResource } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Select, Textarea } from "../../../ui";
import {
  EMPTY_LEAD_DRAFT,
  leadCreateBody,
  leadPatchBody,
  leadToDraft,
  validateLeadDraft,
  type LeadDraft,
} from "../leadModel";
import styles from "../leads.module.css";

export type LeadFormDialogProps = {
  open: boolean;
  /** Absent: create a new lead. */
  lead?: Lead;
  sources: readonly string[];
  onClose: () => void;
  onSaved: (lead: Lead) => void;
};

export function LeadFormDialog({ open, lead, sources, onClose, onSaved }: LeadFormDialogProps) {
  const { lang } = useSession();
  const t = useT();
  const formId = useId();
  const listId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<LeadDraft>(EMPTY_LEAD_DRAFT);
  const [showErrors, setShowErrors] = useState(false);
  const [focusErrors, setFocusErrors] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const courses = useResource((signal) => listCourses({ signal }), [], open);

  // start from the current record every time the dialog opens (reset during render, no effect)
  const openKey = open ? (lead ? `${lead.id}:${lead.updated_at}` : "new") : null;
  const [seenKey, setSeenKey] = useState<string | null>(null);
  if (openKey !== seenKey) {
    setSeenKey(openKey);
    if (openKey) {
      setDraft(lead ? leadToDraft(lead) : EMPTY_LEAD_DRAFT);
      setShowErrors(false);
      setError(null);
    }
  }

  useEffect(() => {
    if (focusErrors) formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [focusErrors]);

  const errors = validateLeadDraft(draft);
  const err = (key: keyof typeof errors) => {
    const e = errors[key];
    return showErrors && e ? tr(lang, e[0], e[1]) : undefined;
  };
  const set = (key: keyof LeadDraft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      setFocusErrors((n) => n + 1);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let saved: Lead;
      if (lead) {
        const body = leadPatchBody(lead, draft);
        saved = Object.keys(body).length ? await updateLead(lead.id, body) : lead;
      } else {
        saved = await createLead(leadCreateBody(draft));
      }
      setBusy(false);
      onSaved(saved);
    } catch (caught) {
      setBusy(false);
      setError(toApiError(caught));
    }
  };

  const courseList = courses.status === "ok" ? courses.data : [];
  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={lead ? t("Изменить лид", "Edit lead") : t("Новый лид", "New lead")}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            {t("Отмена", "Cancel")}
          </Button>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            {lead ? t("Сохранить", "Save") : t("Создать", "Create")}
          </Button>
        </>
      }
    >
      <form id={formId} ref={formRef} className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
        <Field label={t("Имя", "Name")} required error={err("name")}>
          {(p) => <Input {...p} value={draft.name} maxLength={255} autoComplete="off" onChange={(e) => set("name")(e.target.value)} />}
        </Field>
        <div className={styles.formRow}>
          <Field label={t("Телефон", "Phone")} error={err("phone")}>
            {(p) => <Input {...p} type="tel" value={draft.phone} maxLength={32} autoComplete="off" onChange={(e) => set("phone")(e.target.value)} />}
          </Field>
          <Field label="Email" error={err("email")}>
            {(p) => <Input {...p} type="email" value={draft.email} autoComplete="off" onChange={(e) => set("email")(e.target.value)} />}
          </Field>
        </div>
        <div className={styles.formRow}>
          <Field label={t("Источник", "Source")} hint={lead ? undefined : t("Если пусто, будет «site»", "Empty means “site”")} error={err("source")}>
            {(p) => (
              <>
                <Input {...p} list={listId} value={draft.source} maxLength={64} autoComplete="off" onChange={(e) => set("source")(e.target.value)} />
                <datalist id={listId}>
                  {sources.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label={t("Курс", "Course")} hint={courses.status === "error" ? t("Список курсов не загрузился", "Courses did not load") : undefined}>
            {(p) => (
              <Select {...p} value={draft.courseId} onChange={(e) => set("courseId")(e.target.value)} disabled={courses.status === "loading"}>
                <option value="">{t("Не выбран", "None")}</option>
                {courseList.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.code} · {c.title}
                  </option>
                ))}
                {/* keep the current course selectable even when it is not in the list */}
                {draft.courseId && !courseList.some((c) => String(c.id) === draft.courseId) && (
                  <option value={draft.courseId}>#{draft.courseId}</option>
                )}
              </Select>
            )}
          </Field>
        </div>
        <Field label={t("Комментарий", "Comment")} error={err("comment")}>
          {(p) => <Textarea {...p} value={draft.comment} maxLength={2000} onChange={(e) => set("comment")(e.target.value)} />}
        </Field>
        {error && <ErrorNotice error={error} title={t("Не удалось сохранить", "Could not save")} />}
      </form>
    </Dialog>
  );
}
