import { Link } from "react-router-dom";
import type { Course, Enrollment } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { shortDate } from "../../../lib/format";
import type { ResourceHandle } from "../../../lib/useResource";
import { DataState, DataTable, Money, StatusPill, type Column } from "../../../ui";
import styles from "../clients.module.css";

type Props = { enrollments: ResourceHandle<Enrollment[]>; courseById: ReadonlyMap<number, Course> };

export function EnrollmentsPanel({ enrollments, courseById }: Props) {
  const { lang } = useSession();
  const t = useT();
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
    { id: "discount", header: t("Скидка", "Discount"), align: "end", cell: (e) => (e.discount_pct ? `${e.discount_pct} %` : "—") },
    { id: "price", header: t("Цена", "Price"), align: "end", cell: (e) => <Money value={e.price_kzt} /> },
  ];
  return (
    <DataState resource={enrollments} isEmpty={(list) => list.length === 0} empty={t("Записей на курсы нет", "No enrollments")}>
      {(list) => <DataTable caption={t("Записи на курсы", "Enrollments")} captionHidden columns={columns} rows={list} rowKey={(e) => e.id} />}
    </DataState>
  );
}
