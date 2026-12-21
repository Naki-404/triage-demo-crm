/**
 * Task card (/tasks/:id): details, done / reopen and edit (AM), delete (author or admin), comments.
 * Stand rule: comments are requested only from TaskComments, which is rendered only with a Task object
 * the API already returned to this user (GET /api/tasks/{id} is scoped by the backend), never from a bare id.
 */
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { ApiError } from "../../api/client";
import { addTaskComment, deleteTask, getTask, listTaskComments, updateTask } from "../../api/tasks";
import type { Task } from "../../api/types";
import { useCanDeleteTask, useSession, useT } from "../../app/session";
import { dateTime, num, shortDate } from "../../lib/format";
import { positiveInt } from "../../lib/params";
import { toApiError, useResource, type ResourceHandle } from "../../lib/useResource";
import { Button, ConfirmDialog, DataState, ErrorNotice, Field, PageHeader, Section, StatusPill, Textarea, useToast } from "../../ui";
import { TaskFormDialog } from "./components/TaskFormDialog";
import { priorityLabel, priorityTone, taskStatusLabel, taskStatusTone, toggledStatus } from "./taskModel";
import styles from "./tasks.module.css";

export function TaskPage() {
  const taskId = positiveInt(useParams().id);
  const t = useT();
  const [override, setOverride] = useState<Task | null>(null);
  const resource = useResource((signal) => getTask(taskId ?? 0, { signal }), [taskId], taskId !== null);

  if (taskId === null) {
    return (
      <>
        <PageHeader title={t("Задача не найдена", "Task not found")} back={{ to: "/tasks", label: t("Задачи", "Tasks") }} />
        <p className="q-muted">{t("В адресе нет номера задачи.", "The address has no task number.")}</p>
      </>
    );
  }

  const current: ResourceHandle<Task> =
    override && override.id === taskId ? { status: "ok", data: override, reload: resource.reload } : resource;
  return (
    <DataState resource={current} loadingLabel={t("Загрузка задачи", "Loading the task")}>
      {(task) => <TaskView key={task.id} task={task} onSaved={setOverride} />}
    </DataState>
  );
}

function TaskView({ task, onSaved }: { task: Task; onSaved: (task: Task) => void }) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const canDelete = useCanDeleteTask()(task);
  const canWrite = can("tasks.write");
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const [toggling, setToggling] = useState(false);
  const [commentsAdded, setCommentsAdded] = useState(0);

  const toggle = async () => {
    setToggling(true);
    try {
      const saved = await updateTask(task.id, { status: toggledStatus(task) });
      onSaved(saved);
      toast({ tone: "ok", text: saved.status === "done" ? t("Задача выполнена", "Task done") : t("Задача снова открыта", "Task reopened") });
    } catch (err) {
      const e = toApiError(err);
      toast({ tone: "error", text: `${t("Статус не изменён", "Status not changed")}: ${e.detail}`, requestId: e.requestId });
    } finally {
      setToggling(false);
    }
  };

  return (
    <>
      <PageHeader
        title={task.title}
        back={{ to: "/tasks", label: t("Задачи", "Tasks") }}
        meta={t(`Задача #${task.id} · поставлена ${dateTime(task.created_at, lang)}`, `Task #${task.id} · created ${dateTime(task.created_at, lang)}`)}
        actions={
          <>
            {canDelete && (
              <Button variant="danger" onClick={() => setDialog("delete")}>
                {t("Удалить", "Delete")}
              </Button>
            )}
            {canWrite && <Button onClick={() => setDialog("edit")}>{t("Изменить", "Edit")}</Button>}
            {canWrite && (
              <Button variant="primary" busy={toggling} onClick={() => void toggle()}>
                {task.status === "open" ? t("Отметить выполненной", "Mark done") : t("Открыть снова", "Reopen")}
              </Button>
            )}
          </>
        }
      />

      <div className={styles.detail}>
        <div className={styles.mainColumn}>
          <Section title={t("Описание", "Description")}>
            {task.description ? <p className={styles.body}>{task.description}</p> : <p className="q-muted">{t("Без описания", "No description")}</p>}
          </Section>
          <TaskComments task={task} added={commentsAdded} onAdded={() => setCommentsAdded((n) => n + 1)} />
        </div>

        <Section title={t("Сведения", "Details")}>
          <dl className={styles.facts}>
            <div>
              <dt>{t("Статус", "Status")}</dt>
              <dd><StatusPill tone={taskStatusTone(task)}>{taskStatusLabel(task, lang)}</StatusPill></dd>
            </div>
            <div>
              <dt>{t("Приоритет", "Priority")}</dt>
              <dd><StatusPill tone={priorityTone(task.priority)}>{priorityLabel(task.priority, lang)}</StatusPill></dd>
            </div>
            <div>
              <dt>{t("Срок", "Due date")}</dt>
              <dd className={task.overdue ? `q-num ${styles.overdue}` : "q-num"}>
                {task.due_date ? shortDate(task.due_date, lang) : "—"}
              </dd>
            </div>
            <div>
              <dt>{t("Исполнитель", "Assignee")}</dt>
              <dd>{task.assignee_name ?? `#${task.assignee_id}`}</dd>
            </div>
            <div>
              <dt>{t("Клиент", "Client")}</dt>
              <dd>{task.client_id !== null ? <Link to={`/clients/${task.client_id}`}>{task.client_name ?? `#${task.client_id}`}</Link> : "—"}</dd>
            </div>
            {task.completed_at && (
              <div>
                <dt>{t("Выполнена", "Completed")}</dt>
                <dd className="q-num">{dateTime(task.completed_at, lang)}</dd>
              </div>
            )}
          </dl>
        </Section>
      </div>

      {canWrite && (
        <TaskFormDialog
          open={dialog === "edit"}
          task={task}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null);
            onSaved(saved);
            toast({ tone: "ok", text: t("Задача сохранена", "Task saved") });
          }}
        />
      )}
      {canDelete && (
        <ConfirmDialog
          open={dialog === "delete"}
          title={t("Удалить задачу", "Delete the task")}
          description={t(`Задача «${task.title}» и её комментарии будут удалены без возможности восстановления.`,
            `The task “${task.title}” and its comments will be deleted for good.`)}
          confirmLabel={t("Удалить", "Delete")}
          onClose={() => setDialog(null)}
          onConfirm={() => deleteTask(task.id)}
          onDone={() => {
            setDialog(null);
            toast({ tone: "ok", text: t("Задача удалена", "Task deleted") });
            navigate("/tasks");
          }}
        />
      )}
    </>
  );
}

/** Comments of a task object the user already received; `added` bumps a reload after a new comment. */
function TaskComments({ task, added, onAdded }: { task: Task; added: number; onAdded: () => void }) {
  const { lang, can } = useSession();
  const t = useT();
  const comments = useResource((signal) => listTaskComments(task, { signal }), [task.id, added]);
  const count = comments.data?.length ?? task.comments_count;

  return (
    <Section title={t("Комментарии", "Comments")} aside={<span className="q-num">{num(count)}</span>}>
      <DataState resource={comments} isEmpty={(list) => list.length === 0} empty={t("Комментариев пока нет", "No comments yet")}
        loadingLabel={t("Загрузка комментариев", "Loading comments")}>
        {(list) => (
          <ol className={styles.comments}>
            {list.map((c) => (
              <li key={c.id} className={styles.comment}>
                <p className={styles.commentHead}>
                  <span className={styles.commentAuthor}>{c.author_name ?? `#${c.author_id}`}</span>
                  <time dateTime={c.created_at} className="q-num">{dateTime(c.created_at, lang)}</time>
                </p>
                {/* plain text: React escapes it; no HTML rendering here */}
                <p className={styles.body}>{c.body}</p>
              </li>
            ))}
          </ol>
        )}
      </DataState>
      {can("tasks.comment") && <CommentForm task={task} onAdded={onAdded} />}
    </Section>
  );
}

function CommentForm({ task, onAdded }: { task: Task; onAdded: () => void }) {
  const t = useT();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text || text.length > 2000) {
      setInvalid(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addTaskComment(task, text);
      setBody("");
      setInvalid(false);
      onAdded();
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.commentForm} onSubmit={(e) => void submit(e)} noValidate>
      <Field label={t("Новый комментарий", "New comment")}
        hint={t(`${body.length} из 2000`, `${body.length} of 2000`)}
        error={invalid ? (body.trim() ? t("Не длиннее 2000 символов", "2000 characters at most") : t("Напишите текст", "Write something")) : undefined}>
        {(p) => <Textarea {...p} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />}
      </Field>
      {error && <ErrorNotice error={error} title={t("Комментарий не добавлен", "Comment not added")} />}
      <div>
        <Button type="submit" busy={busy}>
          {t("Добавить комментарий", "Add comment")}
        </Button>
      </div>
    </form>
  );
}
