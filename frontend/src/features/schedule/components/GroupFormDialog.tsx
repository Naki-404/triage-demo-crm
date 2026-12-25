/** Create a study group or edit its name, teacher, room and seats. Admin only; the page gates it. */
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../../api/client";
import { listCourses } from "../../../api/commerce";
import { createGroup, updateGroup } from "../../../api/schedule";
import type { Group } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { toApiError, useResource } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Select } from "../../../ui";
import { groupCreateBody, groupDraft, groupPatchBody, refusalText, validateGroup, type GroupDraft, type GroupErrors } from "../schedule";
import styles from "../schedule.module.css";

type Props = { open: boolean; group: Group | null; onClose: () => void; onSaved: (group: Group) => void };

export function GroupFormDialog({ open, group, onClose, onSaved }: Props) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={group ? t("Изменить группу", "Edit group") : t("Новая группа", "New group")}>
      {open && <GroupForm group={group} onCancel={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function GroupForm({ group, onCancel, onSaved }: { group: Group | null; onCancel: () => void; onSaved: (group: Group) => void }) {
  const { lang } = useSession();
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<GroupDraft>(() => groupDraft(group));
  const [errors, setErrors] = useState<GroupErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const courses = useResource((signal) => listCourses({ signal }), [], group === null);

  const set = (key: keyof GroupDraft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const msg = (key: keyof GroupDraft) => {
    const pair = errors[key];
    return pair ? t(pair[0], pair[1]) : undefined;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validateGroup(draft, group?.members_count);
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      if (!group) onSaved(await createGroup(groupCreateBody(draft)));
      else {
        const body = groupPatchBody(group, draft);
        onSaved(Object.keys(body).length ? await updateGroup(group.id, body) : group);
      }
    } catch (err) {
      const x = toApiError(err);
      setFailure(new ApiError(x.status, refusalText(x.detail, lang), x.requestId, x.issues));
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      {group ? (
        <p className={styles.fixed}>{t("Курс", "Course")}: {group.course_title}</p>
      ) : (
        <Field label={t("Курс", "Course")} required error={msg("courseId")}
          hint={courses.status === "error" ? t("Список курсов не загрузился", "Courses did not load") : undefined}>
          {(p) => (
            <Select {...p} value={draft.courseId} disabled={courses.status === "loading"} onChange={(e) => set("courseId")(e.target.value)}>
              <option value="">{t("Выберите курс", "Choose a course")}</option>
              {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </Select>
          )}
        </Field>
      )}
      <div className={styles.formGrid}>
        <Field label={t("Название группы", "Group name")} required error={msg("name")} hint={t("Например, PY-101 вечерняя", "For example, PY-101 evening")}>
          {(p) => <Input {...p} value={draft.name} autoComplete="off" onChange={(e) => set("name")(e.target.value)} />}
        </Field>
        <Field label={t("Мест", "Seats")} required error={msg("capacity")}>
          {(p) => <Input {...p} inputMode="numeric" className="q-num" value={draft.capacity} onChange={(e) => set("capacity")(e.target.value)} />}
        </Field>
        <Field label={t("Преподаватель", "Teacher")} required error={msg("teacher")}>
          {(p) => <Input {...p} value={draft.teacher} autoComplete="off" onChange={(e) => set("teacher")(e.target.value)} />}
        </Field>
        <Field label={t("Кабинет", "Room")} error={msg("room")} hint={t("Оставьте пустым, если занятия онлайн", "Leave empty for online lessons")}>
          {(p) => <Input {...p} value={draft.room} autoComplete="off" onChange={(e) => set("room")(e.target.value)} />}
        </Field>
      </div>
      {failure && <ErrorNotice error={failure} title={t("Не сохранено", "Not saved")} />}
      <div className={styles.formActions}>
        <Button variant="quiet" onClick={onCancel} disabled={busy}>{t("Отмена", "Cancel")}</Button>
        <Button type="submit" variant="primary" busy={busy}>{group ? t("Сохранить", "Save") : t("Создать", "Create")}</Button>
      </div>
    </form>
  );
}
