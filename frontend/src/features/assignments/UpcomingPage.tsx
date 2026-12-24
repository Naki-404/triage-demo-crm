/** A sidebar place for coursework without results yet. */
import { useSession } from "../../app/session";
import { tr } from "../../lib/format";
import { PageHeader } from "../../ui";
import type { AssignmentPageProps } from "./registry";
import styles from "./Assignments.module.css";

export function UpcomingPage({ assignment }: AssignmentPageProps) {
  const { lang } = useSession();
  return (
    <>
      <PageHeader
        back={{ to: "/assignments", label: tr(lang, "Все задания", "All assignments") }}
        title={assignment.course}
        subtitle={tr(lang, assignment.title.ru, assignment.title.en)}
      />
      <p className={styles.empty}>{tr(lang, assignment.summary.ru, assignment.summary.en)}</p>
    </>
  );
}
