/**
 * /groups/:id: seats, students and lessons of one group. An admin edits the group and its lessons;
 * a manager seats own clients and sees other managers' clients only as a number.
 */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getGroup, setEnrollmentGroup, updateGroup } from "../../api/schedule";
import type { GroupDetail, GroupMember, Lesson } from "../../api/types";
import { NotFound } from "../../app/NotFound";
import { useSession, useT } from "../../app/session";
import { dateTime, num } from "../../lib/format";
import { positiveInt } from "../../lib/params";
import { useResource } from "../../lib/useResource";
import { Button, ConfirmDialog, DataState, DataTable, PageHeader, Section, Stat, StatRow, StatusPill, useToast, type Column } from "../../ui";
import { CONTRACT_STATUS, labelOf, toneOf } from "../clients/labels";
import { AddStudentsDialog } from "./components/AddStudentsDialog";
import { GroupFormDialog } from "./components/GroupFormDialog";
import { LessonFormDialog, type LessonTarget } from "./components/LessonFormDialog";
import { dayTitle, freeSeats, splitLessons } from "./schedule";
import styles from "./schedule.module.css";

export function GroupPage() {
  const id = positiveInt(useParams().id);
  if (id === null) return <NotFound />;
  return <GroupView key={id} id={id} />;
}

function GroupView({ id }: { id: number }) {
  const t = useT();
  const group = useResource((signal) => getGroup(id, { signal }), [id]);
  return (
    <DataState resource={group} loadingLabel={t("Загрузка группы", "Loading the group")}>
      {(data) => <GroupBody group={data} reload={group.reload} />}
    </DataState>
  );
}

function GroupBody({ group, reload }: { group: GroupDetail; reload: () => void }) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const [dialog, setDialog] = useState<"edit" | "close" | "students" | null>(null);
  const [lessonTarget, setLessonTarget] = useState<LessonTarget | null>(null);
  const [leaving, setLeaving] = useState<GroupMember | null>(null);
  const [showPast, setShowPast] = useState(false);
  const manage = can("schedule.manage");
  const seat = can("schedule.seat") && group.is_active;
  const { ahead, past } = splitLessons(group.lessons);
  const free = freeSeats(group);

  const done = (text: string) => {
    setDialog(null);
    setLessonTarget(null);
    setLeaving(null);
    toast({ tone: "ok", text });
    reload();
  };

  const lessonColumns: Column<Lesson>[] = [
    { id: "date", header: t("Дата", "Date"), cell: (l) => <time dateTime={l.date}>{dayTitle(l.date, lang)}</time> },
    { id: "time", header: t("Время", "Time"), cell: (l) => <span className="q-num">{l.start}–{l.end}</span> },
    { id: "topic", header: t("Тема", "Topic"), cell: (l) => l.topic ?? <span className="q-muted">—</span> },
    { id: "status", header: t("Статус", "Status"),
      cell: (l) => l.cancelled ? <StatusPill tone="danger">{t("Отменено", "Cancelled")}</StatusPill>
        : past.includes(l) ? <StatusPill>{t("Прошло", "Held")}</StatusPill> : <StatusPill tone="ok">{t("По плану", "Planned")}</StatusPill> },
    ...(manage
      ? [{ id: "edit", header: <span className="q-sr-only">{t("Действие", "Action")}</span>, align: "end" as const,
          cell: (l: Lesson) => (
            <Button size="sm" variant="quiet" aria-label={t(`Изменить занятие ${dayTitle(l.date, lang)}`, `Edit lesson ${dayTitle(l.date, lang)}`)}
              onClick={() => setLessonTarget({ mode: "edit", lesson: l })}>
              {t("Изменить", "Edit")}
            </Button>
          ) }]
      : []),
  ];

  const memberColumns: Column<GroupMember>[] = [
    { id: "name", header: t("Ученик", "Student"), cell: (m) => <Link to={`/clients/${m.client_id}`} className={styles.groupLink}>{m.client_name}</Link> },
    { id: "contract", header: t("Договор", "Contract"),
      cell: (m) => m.contract_id === null ? <StatusPill tone="warn">{t("Без договора", "Not billed")}</StatusPill>
        : <Link to={`/contracts/${m.contract_id}`} className={styles.number}>{m.contract_number}</Link> },
    { id: "status", header: t("Статус договора", "Contract status"),
      cell: (m) => m.contract_status === null ? <span className="q-muted">—</span>
        : <StatusPill tone={toneOf(CONTRACT_STATUS, m.contract_status)}>{labelOf(CONTRACT_STATUS, m.contract_status, lang)}</StatusPill> },
    ...(can("schedule.seat")
      ? [{ id: "remove", header: <span className="q-sr-only">{t("Действие", "Action")}</span>, align: "end" as const,
          cell: (m: GroupMember) => (
            <Button size="sm" variant="quiet" aria-label={t(`Убрать из группы: ${m.client_name}`, `Remove ${m.client_name}`)} onClick={() => setLeaving(m)}>
              {t("Убрать", "Remove")}
            </Button>
          ) }]
      : []),
  ];

  return (
    <>
      <PageHeader
        back={{ to: "/groups", label: t("Группы", "Groups") }}
        title={group.name}
        subtitle={group.course_title}
        meta={`${group.teacher} · ${group.room ?? t("онлайн", "online")}${group.is_active ? "" : ` · ${t("группа закрыта", "closed")}`}`}
        actions={
          manage && (
            <>
              {group.is_active ? (
                <Button onClick={() => setDialog("close")}>{t("Закрыть группу", "Close the group")}</Button>
              ) : (
                <Button onClick={() => void updateGroup(group.id, { is_active: true }).then(() => done(t("Группа снова открыта", "The group is open again")), () => toast({ tone: "error", text: t("Не удалось открыть группу", "Could not reopen the group") }))}>
                  {t("Открыть снова", "Reopen")}
                </Button>
              )}
              <Button onClick={() => setDialog("edit")}>{t("Изменить", "Edit")}</Button>
              {group.is_active && (
                <Button variant="primary" onClick={() => setLessonTarget({ mode: "add", groupId: group.id, groupName: group.name })}>{t("Добавить занятия", "Add lessons")}</Button>
              )}
            </>
          )
        }
      />

      <div className={styles.stats}>
        <StatRow>
          <Stat label={t("Учеников", "Students")} value={`${group.members_count} / ${group.capacity}`} note={free ? t(`Свободно мест: ${free}`, `Free seats: ${free}`) : t("Мест нет", "Full")} />
          <Stat label={t("Осталось занятий", "Lessons left")} value={num(group.lessons_left)} note={t(`Всего ${num(group.lessons_total)}`, `${num(group.lessons_total)} in total`)} />
          <Stat label={t("Ближайшее занятие", "Next lesson")} value={group.next_lesson_at ? dateTime(group.next_lesson_at, lang) : "—"} />
        </StatRow>
      </div>

      <Section title={t("Ученики", "Students")}
        aside={seat && <Button size="sm" disabled={free === 0} onClick={() => setDialog("students")}>{t("Добавить учеников", "Add students")}</Button>}>
        {group.members.length > 0 && <DataTable caption={t("Ученики", "Students")} captionHidden columns={memberColumns} rows={group.members} rowKey={(m) => m.enrollment_id} />}
        {group.members_count === 0 && <p className={styles.quiet}>{t("В группе пока никого нет", "Nobody is in the group yet")}</p>}
        {group.hidden_members > 0 && (
          <p className={styles.hidden}>{t(`Клиентов других менеджеров: ${group.hidden_members}`, `Clients of other managers: ${group.hidden_members}`)}</p>
        )}
      </Section>

      <Section title={t("Занятия", "Lessons")}
        aside={past.length > 0 && (
          <Button size="sm" variant="quiet" aria-expanded={showPast} onClick={() => setShowPast((x) => !x)}>
            {showPast ? t("Скрыть прошедшие", "Hide past") : t(`Показать прошедшие (${past.length})`, `Show past (${past.length})`)}
          </Button>
        )}>
        {ahead.length > 0
          ? <DataTable caption={t("Предстоящие занятия", "Lessons ahead")} captionHidden columns={lessonColumns} rows={ahead} rowKey={(l) => l.id} isRowMuted={(l) => l.cancelled} />
          : <p className={styles.quiet}>{t("Предстоящих занятий нет", "No lessons ahead")}</p>}
        {showPast && (
          <div className={styles.past}>
            <DataTable caption={t("Прошедшие занятия", "Past lessons")} columns={lessonColumns} rows={past} rowKey={(l) => l.id} isRowMuted={() => true} />
          </div>
        )}
      </Section>

      {manage && (
        <>
          <GroupFormDialog open={dialog === "edit"} group={group} onClose={() => setDialog(null)} onSaved={() => done(t("Группа сохранена", "Group saved"))} />
          <LessonFormDialog target={lessonTarget} onClose={() => setLessonTarget(null)} onSaved={done} />
          <ConfirmDialog
            open={dialog === "close"}
            title={t("Закрыть группу?", "Close the group?")}
            description={t(`Предстоящие занятия будут отменены: ${group.lessons_left}. Ученики и прошедшие занятия сохранятся, группу можно открыть снова.`,
              `Lessons ahead will be cancelled: ${group.lessons_left}. Students and past lessons stay, and the group can be reopened.`)}
            confirmLabel={t("Закрыть группу", "Close the group")}
            onClose={() => setDialog(null)}
            onConfirm={() => updateGroup(group.id, { is_active: false })}
            onDone={() => done(t("Группа закрыта", "Group closed"))}
          />
        </>
      )}
      {seat && <AddStudentsDialog open={dialog === "students"} groupId={group.id} free={free} onClose={() => setDialog(null)} onSeated={reload} />}
      <ConfirmDialog
        open={leaving !== null}
        title={t("Убрать ученика из группы?", "Remove the student from the group?")}
        description={leaving ? t(`${leaving.client_name}: место освободится, запись на курс и договор останутся.`, `${leaving.client_name}: the seat becomes free, the enrollment and the contract stay.`) : ""}
        confirmLabel={t("Убрать", "Remove")}
        onClose={() => setLeaving(null)}
        onConfirm={() => (leaving ? setEnrollmentGroup(leaving.enrollment_id, null) : Promise.reject(new Error("no student")))}
        onDone={() => done(t("Место освобождено", "The seat was freed"))}
      />
    </>
  );
}
