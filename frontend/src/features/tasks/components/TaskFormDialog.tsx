/**
 * Create or edit a task (AM). The assignee picker lists /api/users/directory; the client can be set
 * only on create (TaskPatch has no client_id) and is found with an explicit search, one request per press.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { listClients } from "../../../api/customers";
import { createTask, updateTask } from "../../../api/tasks";
import type { Client, Task } from "../../../api/types";
import { listUserDirectory } from "../../../api/users";
import { useSession, useT } from "../../../app/session";
import { tr } from "../../../lib/format";
import { toApiError, useResource } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice, Field, Input, Select, Textarea } from "../../../ui";
import { nameIndex } from "../../leads/leadModel";
import {
  emptyTaskDraft,
  isTaskPriority,
  priorityLabel,
  TASK_PRIORITIES,
  taskCreateBody,
  taskPatchBody,
  taskToDraft,
  validateTaskDraft,
  type TaskDraft,
} from "../taskModel";
import styles from "../tasks.module.css";

export type TaskFormDialogProps = {
  open: boolean;
  /** Absent: create a new task. */
  task?: Task;
  /** Preset client for a new task (from ?client_id= on the list). */
  presetClient?: { id: number; name: string } | null;
  onClose: () => void;
  onSaved: (task: Task) => void;
};

export function TaskFormDialog({ open, task, presetClient, onClose, onSaved }: TaskFormDialogProps) {
  const { lang, user } = useSession();
  const t = useT();
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<TaskDraft>(() => emptyTaskDraft(presetClient));
  const [showErrors, setShowErrors] = useState(false);
  const [focusErrors, setFocusErrors] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const directory = useResource((signal) => listUserDirectory({ signal }), [], open);

  const openKey = open ? (task ? `${task.id}:${task.status}:${task.assignee_id}:${task.title}` : `new:${presetClient?.id ?? ""}`) : null;
  const [seenKey, setSeenKey] = useState<string | null>(null);
  if (openKey !== seenKey) {
    setSeenKey(openKey);
    if (openKey) {
      setDraft(task ? taskToDraft(task) : emptyTaskDraft(presetClient));
      setShowErrors(false);
      setError(null);
    }
  }

  useEffect(() => {
    if (focusErrors) formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [focusErrors]);

  const errors = validateTaskDraft(draft);
  const err = (key: keyof typeof errors) => {
    const e = errors[key];
    return showErrors && e ? tr(lang, e[0], e[1]) : undefined;
  };
  const set = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      setFocusErrors((n) => n + 1);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let saved: Task;
      if (task) {
        const body = taskPatchBody(task, draft);
        saved = Object.keys(body).length ? await updateTask(task.id, body) : task;
      } else {
        saved = await createTask(taskCreateBody(draft));
      }
      setBusy(false);
      onSaved(saved);
    } catch (caught) {
      setBusy(false);
      setError(toApiError(caught));
    }
  };

  const people = directory.status === "ok" ? directory.data : [];
  const names = nameIndex(people);
  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={task ? t("Изменить задачу", "Edit task") : t("Новая задача", "New task")}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            {t("Отмена", "Cancel")}
          </Button>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            {task ? t("Сохранить", "Save") : t("Создать", "Create")}
          </Button>
        </>
      }
    >
      <form id={formId} ref={formRef} className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
        <Field label={t("Что сделать", "What to do")} required error={err("title")}>
          {(p) => <Input {...p} value={draft.title} maxLength={200} autoComplete="off" onChange={(e) => set("title", e.target.value)} />}
        </Field>
        <Field label={t("Подробности", "Details")} error={err("description")}>
          {(p) => <Textarea {...p} value={draft.description} maxLength={4000} onChange={(e) => set("description", e.target.value)} />}
        </Field>
        <div className={styles.formRow}>
          <Field label={t("Срок", "Due date")} error={err("dueDate")}>
            {(p) => <Input {...p} type="date" value={draft.dueDate} onChange={(e) => set("dueDate", e.target.value)} />}
          </Field>
          <Field label={t("Приоритет", "Priority")}>
            {(p) => (
              <Select {...p} value={draft.priority} onChange={(e) => isTaskPriority(e.target.value) && set("priority", e.target.value)}>
                {TASK_PRIORITIES.map((pr) => (
                  <option key={pr} value={pr}>{priorityLabel(pr, lang)}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label={t("Исполнитель", "Assignee")}
          hint={directory.status === "error" ? t("Список сотрудников не загрузился", "The staff list did not load") : undefined}>
          {(p) => (
            <Select {...p} value={draft.assigneeId} disabled={directory.status === "loading"} onChange={(e) => set("assigneeId", e.target.value)}>
              {!task && <option value="">{t("Я", "Me")}{user ? ` (${user.full_name?.trim() || user.username})` : ""}</option>}
              {people
                .filter((u) => task || u.id !== user?.id)
                .map((u) => (
                  <option key={u.id} value={String(u.id)}>{names.get(u.id)}</option>
                ))}
              {/* the current assignee may be inactive and missing from the directory */}
              {task && !people.some((u) => String(u.id) === draft.assigneeId) && (
                <option value={draft.assigneeId}>{task.assignee_name ?? `#${task.assignee_id}`}</option>
              )}
            </Select>
          )}
        </Field>
        {task ? (
          task.client_name && (
            <p className={styles.note}>{t(`Клиент: ${task.client_name}. Клиента задачи изменить нельзя.`, `Client: ${task.client_name}. The client of a task cannot be changed.`)}</p>
          )
        ) : (
          <ClientPicker
            value={draft.clientId ? { id: draft.clientId, name: draft.clientName } : null}
            onChange={(c) => setDraft((d) => ({ ...d, clientId: c?.id ?? null, clientName: c?.name ?? "" }))}
          />
        )}
        {error && <ErrorNotice error={error} title={t("Не удалось сохранить", "Could not save")} />}
      </form>
    </Dialog>
  );
}

/** Optional client for a new task: type a name, press Find, pick one result. */
function ClientPicker({ value, onChange }: { value: { id: number; name: string } | null; onChange: (c: { id: number; name: string } | null) => void }) {
  const { can } = useSession();
  const t = useT();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<readonly Client[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  if (!can("clients.read")) return null;

  if (value) {
    return (
      <div className={styles.picked}>
        <span>
          {t("Клиент", "Client")}: <strong>{value.name || `#${value.id}`}</strong>
        </span>
        <Button size="sm" variant="quiet" onClick={() => onChange(null)}>
          {t("Убрать клиента", "Remove client")}
        </Button>
      </div>
    );
  }

  const find = async () => {
    const query = q.trim();
    if (!query) return;
    setBusy(true);
    setError(null);
    try {
      const page = await listClients({ q: query.slice(0, 100), page: 1, page_size: 8 });
      setResults(page.items);
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className={styles.fieldset}>
      <legend>{t("Клиент (необязательно)", "Client (optional)")}</legend>
      <div className={styles.inline}>
        <Field label={t("Имя клиента", "Client name")}>
          {(p) => (
            <Input
              {...p}
              type="search"
              value={q}
              maxLength={100}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                // Enter searches instead of submitting the whole task form
                if (e.key === "Enter") {
                  e.preventDefault();
                  void find();
                }
              }}
            />
          )}
        </Field>
        <Button onClick={() => void find()} busy={busy}>
          {t("Найти", "Find")}
        </Button>
      </div>
      {error && <ErrorNotice error={error} title={t("Поиск не удался", "Search failed")} />}
      <p role="status" className={results?.length === 0 ? styles.note : "q-sr-only"}>
        {results === null ? "" : results.length === 0 ? t("Никого не нашли", "No matches") : t(`Найдено: ${results.length}`, `Found: ${results.length}`)}
      </p>
      {results && results.length > 0 && (
        <ul className={styles.results} aria-label={t("Выберите клиента", "Pick a client")}>
          {results.map((c) => (
            <li key={c.id}>
              <Button size="sm" variant="quiet" onClick={() => onChange({ id: c.id, name: c.name })}>
                {c.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
