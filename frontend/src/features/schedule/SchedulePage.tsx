/**
 * /schedule: one week of lessons, Monday to Sunday, in Almaty time. The week and the filters live in the URL.
 * Everyone reads it; an admin opens a lesson from its time to move or cancel it.
 */
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listLessons } from "../../api/schedule";
import type { Lesson } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { positiveInt } from "../../lib/params";
import { useResource } from "../../lib/useResource";
import { Button, ButtonLink, DataState, Field, PageHeader, Select, useToast } from "../../ui";
import { LessonFormDialog } from "./components/LessonFormDialog";
import { addDays, byDay, dayMonth, todayAlmaty, WEEKDAYS, weekDays, weekFrom, weekTitle } from "./schedule";
import styles from "./schedule.module.css";

export function SchedulePage() {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const today = todayAlmaty();
  const monday = weekFrom(params.get("week"), today);
  const courseId = positiveInt(params.get("course"));
  const teacher = params.get("teacher") ?? "";
  const manage = can("schedule.manage");
  const [editing, setEditing] = useState<Lesson | null>(null);
  const lessons = useResource((signal) => listLessons(monday, addDays(monday, 6), { signal }), [monday]);

  const change = (key: "week" | "course" | "teacher", value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };
  const goTo = (day: string) => change("week", weekFrom(day, today) === weekFrom(null, today) ? "" : weekFrom(day, today));

  const week = lessons.data ?? [];
  const courses = [...new Map(week.map((l) => [l.course_id, l.course_title]))].sort((a, b) => a[1].localeCompare(b[1], lang));
  const teachers = [...new Set(week.map((l) => l.teacher))].sort((a, b) => a.localeCompare(b, lang));
  const filtered = courseId !== null || teacher !== "";

  return (
    <>
      <PageHeader
        title={t("Расписание", "Timetable")}
        subtitle={weekTitle(monday, lang)}
        actions={
          <>
            <Button aria-label={t("Назад, предыдущая неделя", "Back, previous week")} onClick={() => goTo(addDays(monday, -7))}>{t("Назад", "Back")}</Button>
            <Button onClick={() => goTo(today)} disabled={monday === weekFrom(null, today)}>{t("Эта неделя", "This week")}</Button>
            <Button aria-label={t("Вперёд, следующая неделя", "Next, following week")} onClick={() => goTo(addDays(monday, 7))}>{t("Вперёд", "Next")}</Button>
          </>
        }
      />
      <div className={styles.toolbar}>
        <Field label={t("Курс", "Course")}>
          {(p) => (
            <Select {...p} value={courseId ?? ""} onChange={(e) => change("course", e.target.value)}>
              <option value="">{t("Все курсы", "All courses")}</option>
              {courses.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
              {courseId !== null && !courses.some(([id]) => id === courseId) && <option value={courseId}>{t("Выбранный курс", "The chosen course")}</option>}
            </Select>
          )}
        </Field>
        <Field label={t("Преподаватель", "Teacher")}>
          {(p) => (
            <Select {...p} value={teacher} onChange={(e) => change("teacher", e.target.value)}>
              <option value="">{t("Все преподаватели", "All teachers")}</option>
              {teachers.map((name) => <option key={name} value={name}>{name}</option>)}
              {teacher && !teachers.includes(teacher) && <option value={teacher}>{teacher}</option>}
            </Select>
          )}
        </Field>
        <ButtonLink to="/groups" variant="quiet">{t("Все группы", "All groups")}</ButtonLink>
      </div>

      <DataState resource={lessons}>
        {(list) => {
          const shown = list.filter((l) => (courseId === null || l.course_id === courseId) && (!teacher || l.teacher === teacher));
          const days = byDay(shown);
          return (
            <>
              {shown.length === 0 && (
                <p className={styles.notice}>
                  {filtered ? t("По этим условиям на неделе занятий нет", "No lessons match these filters this week")
                    : t("На этой неделе занятий нет", "No lessons this week")}
                </p>
              )}
              <ol className={styles.week}>
                {weekDays(monday).map((day, i) => {
                  const items = days.get(day) ?? [];
                  return (
                    <li key={day} className={styles.day} data-empty={items.length === 0 || undefined} data-today={day === today || undefined}>
                      <h2 className={styles.dayHead} aria-current={day === today ? "date" : undefined}>
                        <span className={styles.dayName}>{t(WEEKDAYS[i].ru, WEEKDAYS[i].en)}</span>
                        <span className={styles.dayDate}>{dayMonth(day, lang)}</span>
                        {day === today && <span className={styles.todayMark}>{t("сегодня", "today")}</span>}
                      </h2>
                      {items.length === 0 ? (
                        <p className={styles.free}>{t("Занятий нет", "No lessons")}</p>
                      ) : (
                        <ul className={styles.lessons}>
                          {items.map((l) => <LessonItem key={l.id} lesson={l} onEdit={manage ? () => setEditing(l) : undefined} />)}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          );
        }}
      </DataState>

      {manage && (
        <LessonFormDialog
          target={editing ? { mode: "edit", lesson: editing } : null}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            toast({ tone: "ok", text });
            lessons.reload();
          }}
        />
      )}
    </>
  );
}

function LessonItem({ lesson, onEdit }: { lesson: Lesson; onEdit?: () => void }) {
  const t = useT();
  const time = `${lesson.start}–${lesson.end}`;
  return (
    <li className={styles.lesson} data-cancelled={lesson.cancelled || undefined}>
      {onEdit ? (
        <button type="button" className={styles.timeButton} onClick={onEdit} aria-label={t(`Изменить занятие ${lesson.group_name}, ${time}`, `Edit lesson ${lesson.group_name}, ${time}`)}>
          {time}
        </button>
      ) : (
        <span className={styles.time}>{time}</span>
      )}
      {lesson.cancelled && <span className={styles.cancelled}>{t("Отменено", "Cancelled")}</span>}
      <Link to={`/groups/${lesson.group_id}`} className={styles.groupLink}>{lesson.group_name}</Link>
      <span className={styles.course}>{lesson.topic ?? lesson.course_title}</span>
      <span className={styles.quiet}>{lesson.teacher}</span>
      <span className={styles.quiet}>{lesson.room ?? t("Онлайн", "Online")}</span>
    </li>
  );
}
