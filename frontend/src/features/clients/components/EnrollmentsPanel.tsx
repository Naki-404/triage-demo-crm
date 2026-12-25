import { useState } from "react";
import { Link } from "react-router-dom";
import type { Course, Enrollment } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { shortDate } from "../../../lib/format";
import type { ResourceHandle } from "../../../lib/useResource";
import { Button, DataState, DataTable, Money, StatusPill, useToast, type Column } from "../../../ui";
import { SeatDialog } from "../../schedule/components/SeatDialog";
import styles from "../clients.module.css";

type Props = { enrollments: ResourceHandle<Enrollment[]>; courseById: ReadonlyMap<number, Course>; clientName: string };

export function EnrollmentsPanel({ enrollments, courseById, clientName }: Props) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const [seating, setSeating] = useState<Enrollment | null>(null);
  const canSeat = can("schedule.seat");
  const columns: readonly Column<Enrollment>[] = [
    {
      id: "course",
      header: t("Курс", "Course"),
      cell: (e) => {
        const course = courseById.get(e.course_id);
        return course ? (
          <>
            {course.title} <span className={`${styles.muted} ${styles.mono}`}>{course.code}</span>
          </>
        ) : (
          <span className={styles.mono}>#{e.course_id}</span>
        );
      },
    },
    { id: "created", header: t("Записан", "Enrolled"), cell: (e) => shortDate(e.created_at, lang) },
    {
      id: "contract",
      header: t("Договор", "Contract"),
      cell: (e) =>
        e.contract_id === null ? (
          <StatusPill tone="warn">{t("Без договора", "Not billed")}</StatusPill>
        ) : (
          <Link to={`/contracts/${e.contract_id}`} className={`${styles.rowLink} ${styles.mono}`}>
            #{e.contract_id}
          </Link>
        ),
    },
    {
      id: "group",
      header: t("Группа", "Group"),
      cell: (e) => (
        <span className={styles.seat}>
          {e.group_id === null ? (
            !canSeat && <span className="q-muted">{t("Не распределён", "No group")}</span>
          ) : (
            <Link to={`/groups/${e.group_id}`} className={styles.rowLink}>
              {e.group_name}
            </Link>
          )}
          {canSeat && (
            <Button size="sm" variant="quiet" onClick={() => setSeating(e)}>
              {e.group_id === null ? t("Выбрать группу", "Choose a group") : t("Сменить", "Change")}
            </Button>
          )}
        </span>
      ),
    },
    { id: "discount", header: t("Скидка", "Discount"), align: "end", cell: (e) => (e.discount_pct ? `${e.discount_pct} %` : "—") },
    { id: "price", header: t("Цена", "Price"), align: "end", cell: (e) => <Money value={e.price_kzt} /> },
  ];
  return (
    <>
      <DataState resource={enrollments} isEmpty={(list) => list.length === 0} empty={t("Записей на курсы нет", "No enrollments")}>
        {(list) => <DataTable caption={t("Записи на курсы", "Enrollments")} captionHidden columns={columns} rows={list} rowKey={(e) => e.id} />}
      </DataState>
      <SeatDialog
        enrollment={seating}
        clientName={clientName}
        courseTitle={seating ? (courseById.get(seating.course_id)?.title ?? `#${seating.course_id}`) : ""}
        onClose={() => setSeating(null)}
        onSaved={(saved) => {
          setSeating(null);
          enrollments.reload();
          toast({ tone: "ok", text: saved.group_name ? t(`Группа: ${saved.group_name}`, `Group: ${saved.group_name}`) : t("Место в группе освобождено", "The seat was freed") });
        }}
      />
    </>
  );
}
