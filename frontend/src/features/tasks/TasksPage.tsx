/**
 * Tasks (/tasks): scope (assigned to me / everything I can see), status, overdue and client filters in
 * the URL. Reads AMV; create, edit and the done / reopen toggle are AM. Non-admins only ever receive
 * tasks assigned to them or created by them (backend), and the scope labels say so.
 */
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { listTasks, updateTask } from "../../api/tasks";
import type { Task } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { num, shortDate } from "../../lib/format";
import { toApiError, useResource } from "../../lib/useResource";
import { Button, DataState, DataTable, Field, PageHeader, Select, StatusPill, useToast, type Column } from "../../ui";
import { TaskFormDialog } from "./components/TaskFormDialog";
import {
  isTaskStatus,
  parseTaskFilters,
  priorityLabel,
  priorityTone,
  taskFiltersToParams,
  taskListQuery,
  taskStatusLabel,
  taskStatusTone,
  toggledStatus,
  type TaskFilters,
} from "./taskModel";
import styles from "./tasks.module.css";

export function TasksPage() {
  const { user, can } = useSession();
  const t = useT();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = parseTaskFilters(params);
  const key = taskFiltersToParams(filters).toString();
  const [creating, setCreating] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const tasks = useResource((signal) => listTasks(taskListQuery(filters), { signal }), [key, refresh]);

  const update = (patch: Partial<TaskFilters>) => setParams(taskFiltersToParams({ ...filters, ...patch }));
  const isAdmin = user?.role === "admin";
  const clientName = filters.clientId && tasks.data ? tasks.data.find((x) => x.client_id === filters.clientId)?.client_name ?? null : null;
  const anyFilter = Boolean(filters.status || filters.overdue || filters.clientId);

  return (
    <>
      <PageHeader
        title={t("Задачи", "Tasks")}
        subtitle={t("Звонки, встречи и напоминания отдела продаж", "Calls, meetings and reminders of the sales team")}
        meta={tasks.data ? t(`Показано: ${num(tasks.data.length)}`, `Showing: ${num(tasks.data.length)}`) : undefined}
        actions={
          can("tasks.write") && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              {t("Новая задача", "New task")}
            </Button>
          )
        }
      />

      <div className={styles.toolbar}>
        <div className={styles.segmented} role="group" aria-label={t("Какие задачи", "Which tasks")}>
          <Button size="sm" variant={filters.scope === "mine" ? "secondary" : "quiet"} aria-pressed={filters.scope === "mine"}
            onClick={() => update({ scope: "mine" })}>
            {t("Назначены мне", "Assigned to me")}
          </Button>
          <Button size="sm" variant={filters.scope === "all" ? "secondary" : "quiet"} aria-pressed={filters.scope === "all"}
            onClick={() => update({ scope: "all" })}>
            {isAdmin ? t("Все задачи", "All tasks") : t("Мои и поставленные мной", "Mine and set by me")}
          </Button>
        </div>

        <Field label={t("Статус", "Status")}>
          {(p) => (
            <Select {...p} value={filters.overdue ? "open" : (filters.status ?? "")} disabled={filters.overdue}
              onChange={(e) => update({ status: isTaskStatus(e.target.value) ? e.target.value : null })}>
              <option value="">{t("Любой", "Any")}</option>
              <option value="open">{t("Открытые", "Open")}</option>
              <option value="done">{t("Выполненные", "Done")}</option>
            </Select>
          )}
        </Field>

        <label className={styles.check}>
          <input type="checkbox" checked={filters.overdue} onChange={(e) => update({ overdue: e.target.checked })} />
          {t("Только просроченные", "Overdue only")}
        </label>

        {filters.clientId && (
          <div className={styles.picked}>
            <span>
              {t("Клиент", "Client")}: <Link to={`/clients/${filters.clientId}`}>{clientName ?? `#${filters.clientId}`}</Link>
            </span>
            <Button size="sm" variant="quiet" onClick={() => update({ clientId: null })}>
              {t("Все клиенты", "All clients")}
            </Button>
          </div>
        )}
      </div>

      <DataState
        resource={tasks}
        isEmpty={(list) => list.length === 0}
        empty={anyFilter ? t("По этим условиям задач нет", "No tasks match these filters")
          : filters.scope === "mine" ? t("На вас ничего не назначено", "Nothing is assigned to you") : t("Задач пока нет", "No tasks yet")}
      >
        {(list) => <TaskTable tasks={list} onChanged={() => setRefresh((n) => n + 1)} />}
      </DataState>

      {can("tasks.write") && (
        <TaskFormDialog
          open={creating}
          presetClient={filters.clientId ? { id: filters.clientId, name: clientName ?? "" } : null}
          onClose={() => setCreating(false)}
          onSaved={(task) => {
            setCreating(false);
            navigate(`/tasks/${task.id}`);
          }}
        />
      )}
    </>
  );
}

function TaskTable({ tasks, onChanged }: { tasks: readonly Task[]; onChanged: () => void }) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);

  const toggle = async (task: Task) => {
    setBusyId(task.id);
    try {
      const saved = await updateTask(task.id, { status: toggledStatus(task) });
      toast({ tone: "ok", text: saved.status === "done" ? t(`Выполнена: ${saved.title}`, `Done: ${saved.title}`) : t(`Снова открыта: ${saved.title}`, `Reopened: ${saved.title}`) });
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast({ tone: "error", text: `${t("Статус не изменён", "Status not changed")}: ${e.detail}`, requestId: e.requestId });
    } finally {
      setBusyId(null);
    }
  };

  const columns: Column<Task>[] = [
    { id: "title", header: t("Задача", "Task"),
      cell: (x) => <Link to={`/tasks/${x.id}`} className={styles.rowLink}>{x.title}</Link> },
    { id: "status", header: t("Статус", "Status"), cell: (x) => <StatusPill tone={taskStatusTone(x)}>{taskStatusLabel(x, lang)}</StatusPill> },
    { id: "priority", header: t("Приоритет", "Priority"), cell: (x) => <StatusPill tone={priorityTone(x.priority)}>{priorityLabel(x.priority, lang)}</StatusPill> },
    { id: "due", header: t("Срок", "Due"), align: "end",
      cell: (x) => (x.due_date ? <time dateTime={x.due_date} className={x.overdue ? styles.overdue : undefined}>{shortDate(x.due_date, lang)}</time> : <span className="q-muted">—</span>) },
    { id: "assignee", header: t("Исполнитель", "Assignee"), cell: (x) => x.assignee_name ?? `#${x.assignee_id}` },
    { id: "client", header: t("Клиент", "Client"),
      cell: (x) => (x.client_id !== null ? <Link to={`/clients/${x.client_id}`}>{x.client_name ?? `#${x.client_id}`}</Link> : <span className="q-muted">—</span>) },
    { id: "comments", header: t("Комм.", "Notes"), align: "end",
      cell: (x) => (
        <span>
          {num(x.comments_count)}
          <span className="q-sr-only"> {t("комментариев", "comments")}</span>
        </span>
      ) },
  ];
  if (can("tasks.write")) {
    columns.push({
      id: "action",
      header: <span className="q-sr-only">{t("Действие", "Action")}</span>,
      align: "end",
      cell: (x) => (
        <Button size="sm" variant="quiet" busy={busyId === x.id} onClick={() => void toggle(x)}
          aria-label={x.status === "open" ? t(`Отметить выполненной: ${x.title}`, `Mark done: ${x.title}`) : t(`Открыть снова: ${x.title}`, `Reopen: ${x.title}`)}>
          {x.status === "open" ? t("Отметить выполненной", "Mark done") : t("Открыть снова", "Reopen")}
        </Button>
      ),
    });
  }
  return (
    <DataTable caption={t("Задачи", "Tasks")} captionHidden columns={columns} rows={tasks} rowKey={(x) => x.id}
      isRowMuted={(x) => x.status === "done"} />
  );
}
