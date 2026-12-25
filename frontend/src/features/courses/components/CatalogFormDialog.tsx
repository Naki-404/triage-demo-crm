/** Create or edit a course or a package. Admin only; the page gates it. */
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../../api/client";
import { createCourse, createPackage, updateCourse, updatePackage } from "../../../api/commerce";
import type { Course, Package } from "../../../api/types";
import { useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Money, Textarea } from "../../../ui";
import {
  catalogErrorText,
  courseCreateBody,
  coursePatchBody,
  draftOf,
  EMPTY_DRAFT,
  packageCreateBody,
  packagePatchBody,
  validateCatalog,
  type CatalogDraft,
  type CatalogErrors,
  type CatalogField,
} from "../catalogForm";
import styles from "../CoursesPage.module.css";

export type CatalogTarget = { kind: "course"; item: Course | null } | { kind: "package"; item: Package | null };

type Props = { target: CatalogTarget | null; courses: readonly Course[]; onClose: () => void; onSaved: (title: string) => void };

export function CatalogFormDialog({ target, courses, onClose, onSaved }: Props) {
  const t = useT();
  const title = !target
    ? ""
    : target.kind === "course"
      ? target.item ? t("Изменить курс", "Edit course") : t("Новый курс", "New course")
      : target.item ? t("Изменить пакет", "Edit package") : t("Новый пакет", "New package");
  return (
    <Dialog open={target !== null} onClose={onClose} title={title}>
      {target && <CatalogForm target={target} courses={courses} onCancel={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

async function save(target: CatalogTarget, draft: CatalogDraft): Promise<string> {
  if (target.kind === "course") {
    if (!target.item) return (await createCourse(courseCreateBody(draft))).title;
    const body = coursePatchBody(target.item, draft);
    return Object.keys(body).length ? (await updateCourse(target.item.id, body)).title : target.item.title;
  }
  if (!target.item) return (await createPackage(packageCreateBody(draft))).title;
  const body = packagePatchBody(target.item, draft);
  return Object.keys(body).length ? (await updatePackage(target.item.id, body)).title : target.item.title;
}

function CatalogForm({ target, courses, onCancel, onSaved }: { target: CatalogTarget; courses: readonly Course[]; onCancel: () => void; onSaved: (title: string) => void }) {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<CatalogDraft>(() => (target.item ? draftOf(target.item) : EMPTY_DRAFT));
  const [errors, setErrors] = useState<CatalogErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const isCourse = target.kind === "course";
  const editing = target.item !== null;

  const set = <K extends keyof CatalogDraft>(key: K, value: CatalogDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const msg = (field: CatalogField) => {
    const pair = errors[field];
    return pair ? t(pair[0], pair[1]) : undefined;
  };
  // a withdrawn course already in the package stays visible, so it can be taken out
  const choices = courses.filter((c) => c.is_active || draft.courseIds.includes(c.id));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validateCatalog(draft, target.kind, editing ? "edit" : "create");
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true'], [data-invalid='true'] input")?.focus());
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      onSaved(await save(target, draft));
    } catch (err) {
      const apiError = toApiError(err);
      const [ru, en] = catalogErrorText(apiError.detail);
      setFailure(new ApiError(apiError.status, t(ru, en), apiError.requestId, apiError.issues));
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      {editing ? (
        <p className={styles.fixedCode}>
          {t("Код", "Code")} <span className={styles.code}>{draft.code}</span>
        </p>
      ) : (
        <Field label={t("Код", "Code")} required error={msg("code")} hint={t("Например, PY-101. Потом изменить нельзя: код попадает в договоры и 1С", "For example PY-101. It cannot be changed later: contracts and 1C use it")}>
          {(p) => <Input {...p} value={draft.code} className="q-num" autoComplete="off" spellCheck={false} onChange={(e) => set("code", e.target.value)} />}
        </Field>
      )}
      <Field label={t("Название", "Title")} required error={msg("title")}>
        {(p) => <Input {...p} value={draft.title} autoComplete="off" onChange={(e) => set("title", e.target.value)} />}
      </Field>
      {isCourse && (
        <Field label={t("Описание", "Description")} error={msg("description")}>
          {(p) => <Textarea {...p} rows={3} value={draft.description} onChange={(e) => set("description", e.target.value)} />}
        </Field>
      )}
      <Field
        label={t("Цена, ₸", "Price, ₸")}
        required
        error={msg("price")}
        hint={editing ? t("Новая цена действует для новых записей. Уже оформленные записи и договоры не меняются", "The new price applies to new enrollments. Existing enrollments and contracts keep theirs") : undefined}
      >
        {(p) => <Input {...p} inputMode="decimal" className="q-num" value={draft.price} autoComplete="off" onChange={(e) => set("price", e.target.value)} />}
      </Field>

      {!isCourse && (
        <fieldset className={styles.fieldset} data-invalid={errors.courseIds ? "true" : undefined} aria-describedby={errors.courseIds ? "package-courses-error" : undefined}>
          <legend className={styles.legend}>{t("Курсы в пакете", "Courses in the package")}</legend>
          <ul className={styles.choices}>
            {choices.map((c) => (
              <li key={c.id}>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={draft.courseIds.includes(c.id)}
                    onChange={(e) => set("courseIds", e.target.checked ? [...draft.courseIds, c.id] : draft.courseIds.filter((id) => id !== c.id))}
                  />
                  <span className={styles.choiceTitle}>{c.is_active ? c.title : t(`${c.title} (снят с продажи)`, `${c.title} (withdrawn)`)}</span>
                  <Money value={c.price_kzt} />
                </label>
              </li>
            ))}
          </ul>
          {errors.courseIds && <p id="package-courses-error" className={styles.fieldError}>{msg("courseIds")}</p>}
        </fieldset>
      )}

      {editing && (
        <label className={styles.check}>
          <input type="checkbox" checked={draft.onSale} onChange={(e) => set("onSale", e.target.checked)} />
          <span>{t("В продаже: можно записывать новых клиентов", "On sale: new clients can be enrolled")}</span>
        </label>
      )}

      {failure && <ErrorNotice error={failure} title={t("Не сохранено", "Not saved")} />}
      <div className={styles.formActions}>
        <Button variant="quiet" onClick={onCancel} disabled={busy}>{t("Отмена", "Cancel")}</Button>
        <Button type="submit" variant="primary" busy={busy}>{editing ? t("Сохранить", "Save") : t("Создать", "Create")}</Button>
      </div>
    </form>
  );
}
