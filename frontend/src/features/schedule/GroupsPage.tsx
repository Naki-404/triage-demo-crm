/** /groups: study groups with their seats and next lesson. Everyone reads; an admin creates. */
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { listGroups } from "../../api/schedule";
import type { Group } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { dateTime, num } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { Button, DataState, DataTable, FilterChips, PageHeader, StatusPill, type Column } from "../../ui";
import { GroupFormDialog } from "./components/GroupFormDialog";
import { freeSeats } from "./schedule";
import styles from "./schedule.module.css";

export function GroupsPage() {
  const { lang, can } = useSession();
  const t = useT();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const withClosed = params.get("closed") === "1";
  const [creating, setCreating] = useState(false);
  const manage = can("schedule.manage");
  const groups = useResource((signal) => listGroups(withClosed ? { include_closed: true } : {}, { signal }), [withClosed]);

  const columns: Column<Group>[] = [
    { id: "name", header: t("Группа", "Group"), cell: (g) => <Link to={`/groups/${g.id}`} className={styles.groupLink}>{g.name}</Link> },
    { id: "course", header: t("Курс", "Course"), cell: (g) => g.course_title },
    { id: "teacher", header: t("Преподаватель", "Teacher"), cell: (g) => g.teacher },
    { id: "room", header: t("Кабинет", "Room"), cell: (g) => g.room ?? t("Онлайн", "Online") },
    { id: "next", header: t("Ближайшее занятие", "Next lesson"),
      cell: (g) => !g.is_active ? <StatusPill>{t("Закрыта", "Closed")}</StatusPill>
        : g.next_lesson_at ? <time dateTime={`${g.next_lesson_at}Z`} className="q-num">{dateTime(g.next_lesson_at, lang)}</time>
          : <StatusPill tone="warn">{t("Не назначено", "Not planned")}</StatusPill> },
    { id: "left", header: t("Осталось занятий", "Lessons left"), align: "end", cell: (g) => num(g.lessons_left) },
    { id: "seats", header: t("Учеников / мест", "Students / seats"), align: "end",
      cell: (g) => (
        <>
          {g.members_count} / {g.capacity}
          {freeSeats(g) === 0 && <span className={styles.full}> {t("мест нет", "full")}</span>}
        </>
      ) },
  ];

  return (
    <>
      <PageHeader
        title={t("Группы", "Groups")}
        subtitle={t("Кто, где и с кем занимается", "Who studies where and with whom")}
        actions={manage && <Button variant="primary" onClick={() => setCreating(true)}>{t("Новая группа", "New group")}</Button>}
      />
      <div className={styles.toolbar}>
        <FilterChips label={t("Какие группы", "Which groups")}
          chips={[{ id: "closed", label: t("Показать закрытые", "Show closed"), pressed: withClosed, onToggle: () => setParams(withClosed ? {} : { closed: "1" }) }]} />
      </div>
      <DataState resource={groups} isEmpty={(list) => list.length === 0}
        empty={manage ? t("Групп пока нет. Создайте первую, затем добавьте в неё занятия и учеников", "No groups yet. Create one, then add lessons and students") : t("Групп пока нет", "No groups yet")}>
        {(list) => <DataTable caption={t("Группы", "Groups")} captionHidden columns={columns} rows={list} rowKey={(g) => g.id} isRowMuted={(g) => !g.is_active} />}
      </DataState>
      {manage && (
        <GroupFormDialog open={creating} group={null} onClose={() => setCreating(false)}
          onSaved={(g) => {
            setCreating(false);
            navigate(`/groups/${g.id}`);
          }} />
      )}
    </>
  );
}
