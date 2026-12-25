/** Add lessons to a group (one or a weekly series), or move, cancel, restore and delete one lesson. Admin only. */
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../../api/client";
import { addLessons, deleteLesson, updateLesson } from "../../../api/schedule";
import type { Lesson } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input } from "../../../ui";
import {
  dayTitle, lessonDraft, lessonPatchBody, refusalText, seriesBody, seriesSpan, todayAlmaty, validateLesson, WEEKDAYS,
  type LessonDraft, type LessonErrors,
} from "../schedule";
import styles from "../schedule.module.css";

export type LessonTarget = { mode: "add"; groupId: number; groupName: string } | { mode: "edit"; lesson: Lesson };

type Props = { target: LessonTarget | null; onClose: () => void; onSaved: (message: string) => void };

export function LessonFormDialog({ target, onClose, onSaved }: Props) {
  const t = useT();
  const name = target ? (target.mode === "add" ? target.groupName : target.lesson.group_name) : "";
  return (
    <Dialog open={target !== null} onClose={onClose} title={target?.mode === "edit" ? t("Занятие", "Lesson") : t("Добавить занятия", "Add lessons")}
      description={`${t("Группа", "Group")} ${name}`}>
      {target && <LessonForm target={target} onCancel={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function LessonForm({ target, onCancel, onSaved }: { target: LessonTarget; onCancel: () => void; onSaved: (message: string) => void }) {
  const { lang } = useSession();
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const lesson = target.mode === "edit" ? target.lesson : null;
  const [draft, setDraft] = useState<LessonDraft>(() => lessonDraft(lesson, todayAlmaty()));
  const [errors, setErrors] = useState<LessonErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [begun] = useState(() => lesson !== null && Date.parse(`${lesson.starts_at}Z`) <= Date.now());

  const set = <K extends keyof LessonDraft>(key: K, value: LessonDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const msg = (key: keyof LessonDraft) => {
    const pair = errors[key];
    return pair ? t(pair[0], pair[1]) : undefined;
  };
  const span = lesson ? null : seriesSpan(draft);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setFailure(null);
    try {
      onSaved(await action());
    } catch (err) {
      const x = toApiError(err);
      setFailure(new ApiError(x.status, refusalText(x.detail, lang), x.requestId, x.issues));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = validateLesson(draft);
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true'], [data-invalid='true'] input")?.focus());
      return;
    }
    void run(async () => {
      if (target.mode === "add") {
        const rows = await addLessons(target.groupId, seriesBody(draft));
        return t(`Добавлено занятий: ${rows.length}`, `Lessons added: ${rows.length}`);
      }
      const body = lessonPatchBody(target.lesson, draft);
      if (Object.keys(body).length) await updateLesson(target.lesson.id, body);
      return t("Занятие сохранено", "Lesson saved");
    });
  };

  return (
    <form ref={formRef} className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.formGrid}>
        <Field label={lesson ? t("Дата", "Date") : t("Начиная с", "Starting from")} required error={msg("date")}>
          {(p) => <Input {...p} type="date" value={draft.date} min="2000-01-01" max="2100-12-31" onChange={(e) => set("date", e.target.value)} />}
        </Field>
        <Field label={t("Начало, время Алматы", "Start, Almaty time")} required error={msg("start")}>
          {(p) => <Input {...p} type="time" value={draft.start} onChange={(e) => set("start", e.target.value)} />}
        </Field>
        <Field label={t("Длительность, мин", "Length, min")} required error={msg("duration")}>
          {(p) => <Input {...p} inputMode="numeric" className="q-num" value={draft.duration} onChange={(e) => set("duration", e.target.value)} />}
        </Field>
        {!lesson && (
          <Field label={t("Сколько занятий", "How many lessons")} required error={msg("count")}>
            {(p) => <Input {...p} inputMode="numeric" className="q-num" value={draft.count} onChange={(e) => set("count", e.target.value)} />}
          </Field>
        )}
      </div>

      {!lesson && draft.count.trim() !== "1" && (
        <fieldset className={styles.fieldset} data-invalid={errors.weekdays ? "true" : undefined} aria-describedby={errors.weekdays ? "weekdays-error" : undefined}>
          <legend className={styles.legend}>{t("Дни недели", "Weekdays")}</legend>
          <div className={styles.weekdays}>
            {WEEKDAYS.map((day, i) => (
              <label key={day.en} className={styles.weekday}>
                <input type="checkbox" checked={draft.weekdays.includes(i)}
                  onChange={(e) => set("weekdays", e.target.checked ? [...draft.weekdays, i] : draft.weekdays.filter((x) => x !== i))} />
                <span>{t(day.ru, day.en)}</span>
              </label>
            ))}
          </div>
          {errors.weekdays && <p id="weekdays-error" className={styles.fieldError}>{msg("weekdays")}</p>}
        </fieldset>
      )}

      <Field label={t("Тема", "Topic")} error={msg("topic")}>
        {(p) => <Input {...p} value={draft.topic} autoComplete="off" onChange={(e) => set("topic", e.target.value)} />}
      </Field>

      {span && (
        <p className={styles.span} aria-live="polite">
          {span.first === span.last
            ? t(`Одно занятие: ${dayTitle(span.first, lang)}`, `One lesson: ${dayTitle(span.first, lang)}`)
            : t(`С ${dayTitle(span.first, lang)} по ${dayTitle(span.last, lang)}`, `From ${dayTitle(span.first, lang)} to ${dayTitle(span.last, lang)}`)}
        </p>
      )}

      {failure && <ErrorNotice error={failure} title={t("Не сохранено", "Not saved")} />}
      <div className={styles.formActions}>
        {lesson && (
          <div className={styles.lessonActions}>
            <Button disabled={busy}
              onClick={() => void run(async () => {
                await updateLesson(lesson.id, { cancelled: !lesson.cancelled });
                return lesson.cancelled ? t("Занятие возвращено в расписание", "The lesson is back in the timetable") : t("Занятие отменено", "Lesson cancelled");
              })}>
              {lesson.cancelled ? t("Вернуть в расписание", "Restore") : t("Отменить занятие", "Cancel the lesson")}
            </Button>
            {!begun && lesson.cancelled && (
              <Button variant="danger" disabled={busy}
                onClick={() => void run(async () => {
                  await deleteLesson(lesson.id);
                  return t("Занятие удалено", "Lesson deleted");
                })}>
                {t("Удалить", "Delete")}
              </Button>
            )}
          </div>
        )}
        <Button variant="quiet" onClick={onCancel} disabled={busy}>{t("Закрыть", "Close")}</Button>
        <Button type="submit" variant="primary" busy={busy}>{lesson ? t("Сохранить", "Save") : t("Добавить", "Add")}</Button>
      </div>
    </form>
  );
}
