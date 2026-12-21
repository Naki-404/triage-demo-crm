import { Link } from "react-router-dom";
import type { Task } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { shortDate } from "../../../lib/format";
import type { ResourceHandle } from "../../../lib/useResource";
import { DataState, DataTable, StatusPill, type Column } from "../../../ui";
import styles from "../clients.module.css";
import { TASK_PRIORITY, TASK_STATUS, labelOf, toneOf } from "../labels";

/** Read-only list of this client's tasks; editing lives on /tasks/:id. */
export function TasksPanel({ tasks }: { tasks: ResourceHandle<Task[]> }) {
  const { lang, user } = useSession();
  const t = useT();
  const columns: readonly Column<Task>[] = [
    {
      id: "title",
      header: t("Задача", "Task"),
      cell: (task) => (
        <Link to={`/tasks/${task.id}`} className={styles.rowLink}>
          {task.title}
        </Link>
      ),
    },
    {
      id: "due",
      header: t("Срок", "Due"),
      cell: (task) =>
        task.overdue ? (
          <StatusPill tone="danger">
            {t("Просрочена", "Overdue")} · {shortDate(task.due_date, lang)}
          </StatusPill>
        ) : (
          <span className={styles.nowrap}>{shortDate(task.due_date, lang)}</span>
        ),
    },
    { id: "priority", header: t("Приоритет", "Priority"), cell: (task) => <StatusPill tone={toneOf(TASK_PRIORITY, task.priority)}>{labelOf(TASK_PRIORITY, task.priority, lang)}</StatusPill> },
    { id: "status", header: t("Статус", "Status"), cell: (task) => <StatusPill tone={toneOf(TASK_STATUS, task.status)}>{labelOf(TASK_STATUS, task.status, lang)}</StatusPill> },
    { id: "assignee", header: t("Исполнитель", "Assignee"), cell: (task) => task.assignee_name ?? `#${task.assignee_id}` },
  ];
  return (
    <div className={styles.stack}>
      {user?.role !== "admin" && (
        <p className={styles.panelNote}>{t("Показаны задачи, где вы исполнитель или автор", "Showing tasks assigned to you or created by you")}</p>
      )}
      <DataState resource={tasks} isEmpty={(list) => list.length === 0} empty={t("Задач по клиенту нет", "No tasks for this client")}>
        {(list) => (
          <DataTable caption={t("Задачи по клиенту", "Client tasks")} captionHidden columns={columns} rows={list} rowKey={(task) => task.id} isRowMuted={(task) => task.status === "done"} />
        )}
      </DataState>
    </div>
  );
}
