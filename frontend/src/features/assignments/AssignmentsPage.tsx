/** /assignments: one ledger row per registry entry, with the progress the assignment reports. */
import { Link } from "react-router-dom";
import { useSession } from "../../app/session";
import { tr } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { DataState, Num, PageHeader } from "../../ui";
import { ASSIGNMENTS, type Assignment } from "./registry";
import styles from "./Assignments.module.css";

function ProgressLine({ assignment }: { assignment: Assignment }) {
  const { lang, can } = useSession();
  const load = assignment.progress;
  const allowed = can("assignments.read") && load !== undefined;
  const progress = useResource((signal) => (load ? load(signal) : Promise.reject(new Error("no progress"))), [assignment.slug], allowed);
  if (!allowed) return null;
  return (
    <DataState resource={progress} loadingLabel={tr(lang, "Загружаем прогресс…", "Loading progress…")}>
      {({ done, total }) => (
        <div className={styles.progress}>
          <span className={styles.bar} aria-hidden="true">
            <span className={styles.fill} style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }} />
          </span>
          <span className={styles.progressText}>
            <Num>{done} / {total}</Num> {tr(lang, "задач с результатами", "tasks with results")}
          </span>
        </div>
      )}
    </DataState>
  );
}

export function AssignmentsPage() {
  const { lang } = useSession();
  return (
    <>
      <PageHeader
        title={tr(lang, "Задания", "Assignments")}
        subtitle={tr(lang, "Курсовые задания и сохранённые результаты их ноутбуков", "Course assignments and the saved results of their notebooks")}
      />
      {ASSIGNMENTS.length === 0 ? (
        <p className={styles.empty}>{tr(lang, "Заданий пока нет", "No assignments yet")}</p>
      ) : (
        <ul className={styles.list}>
          {ASSIGNMENTS.map((a) => (
            <li key={a.slug} className={styles.row}>
              <span className={styles.code}>{a.code}</span>
              <div className={styles.body}>
                <p className={styles.course}>{a.course}</p>
                <h2 className={styles.title}>
                  <Link to={`/assignments/${a.slug}`}>{tr(lang, a.title.ru, a.title.en)}</Link>
                </h2>
                <p className={styles.summary}>{tr(lang, a.summary.ru, a.summary.en)}</p>
                <ProgressLine assignment={a} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
