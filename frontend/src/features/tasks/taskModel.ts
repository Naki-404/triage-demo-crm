/** Pure helpers of the task screens: labels, URL filters, form drafts and request bodies. */
import type { TaskListQuery } from "../../api/tasks";
import type { Task, TaskCreate, TaskPatch, TaskPriority, TaskStatus } from "../../api/types";
import { tr, type Lang } from "../../lib/format";
import { rowOf } from "../../lib/labels";
import { positiveInt } from "../../lib/params";
import type { Tone } from "../../ui";

export const TASK_PRIORITIES: readonly TaskPriority[] = ["high", "normal", "low"];
export const TASK_STATUSES: readonly TaskStatus[] = ["open", "done"];

const PRIORITY_TEXT: Readonly<Record<TaskPriority, readonly [string, string, Tone]>> = {
  high: ["Высокий", "High", "warn"],
  normal: ["Обычный", "Normal", "neutral"],
  low: ["Низкий", "Low", "neutral"],
};

const STATUS_TEXT: Readonly<Record<TaskStatus, readonly [string, string, Tone]>> = {
  open: ["Открыта", "Open", "info"],
  done: ["Выполнена", "Done", "ok"],
};

export function isTaskPriority(value: unknown): value is TaskPriority {
  return typeof value === "string" && (TASK_PRIORITIES as readonly string[]).includes(value);
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && (TASK_STATUSES as readonly string[]).includes(value);
}

/** Words for a priority; a value the server added later is shown as is. */
export function priorityLabel(p: string, lang: Lang): string {
  const row = rowOf(PRIORITY_TEXT, p);
  return row ? tr(lang, row[0], row[1]) : p;
}

export function priorityTone(p: string): Tone {
  return rowOf(PRIORITY_TEXT, p)?.[2] ?? "neutral";
}

/** An overdue open task reads as "Просрочена"; the backend computes `overdue`. */
export function taskStatusLabel(task: Pick<Task, "status" | "overdue">, lang: Lang): string {
  if (task.status === "open" && task.overdue) return tr(lang, "Просрочена", "Overdue");
  const row = rowOf(STATUS_TEXT, task.status);
  return row ? tr(lang, row[0], row[1]) : task.status;
}

export function taskStatusTone(task: Pick<Task, "status" | "overdue">): Tone {
  if (task.status === "open" && task.overdue) return "danger";
  return rowOf(STATUS_TEXT, task.status)?.[2] ?? "neutral";
}

// ------------------------------------------------------------------------------------------------ filters
export type TaskFilters = {
  scope: "mine" | "all";
  status: TaskStatus | null;
  overdue: boolean;
  clientId: number | null;
};

export function parseTaskFilters(params: URLSearchParams): TaskFilters {
  const status = params.get("status");
  return {
    scope: params.get("scope") === "all" ? "all" : "mine",
    status: isTaskStatus(status) ? status : null,
    overdue: params.get("overdue") === "true",
    clientId: positiveInt(params.get("client_id")),
  };
}

export function taskFiltersToParams(f: TaskFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.scope === "all") p.set("scope", "all");
  if (f.status) p.set("status", f.status);
  if (f.overdue) p.set("overdue", "true");
  if (f.clientId) p.set("client_id", String(f.clientId));
  return p;
}

export function taskListQuery(f: TaskFilters): TaskListQuery {
  return {
    scope: f.scope,
    // overdue means open by definition; sending status=done with it would always be empty
    status: f.overdue ? undefined : (f.status ?? undefined),
    overdue: f.overdue || undefined,
    client_id: f.clientId ?? undefined,
  };
}

// ------------------------------------------------------------------------------------------------ forms
export type TaskDraft = {
  title: string;
  description: string;
  dueDate: string;
  priority: TaskPriority;
  /** "" means "me" on create (the backend assigns the author). */
  assigneeId: string;
  clientId: number | null;
  clientName: string;
};

export function emptyTaskDraft(client?: { id: number; name: string } | null): TaskDraft {
  return { title: "", description: "", dueDate: "", priority: "normal", assigneeId: "", clientId: client?.id ?? null, clientName: client?.name ?? "" };
}

export function taskToDraft(task: Task): TaskDraft {
  return {
    title: task.title,
    description: task.description ?? "",
    dueDate: task.due_date ?? "",
    priority: task.priority,
    assigneeId: String(task.assignee_id),
    clientId: task.client_id,
    clientName: task.client_name ?? "",
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateTaskDraft(d: TaskDraft): Partial<Record<"title" | "description" | "dueDate", readonly [string, string]>> {
  const errors: Partial<Record<"title" | "description" | "dueDate", readonly [string, string]>> = {};
  if (!d.title.trim()) errors.title = ["Укажите, что сделать", "Say what to do"];
  else if (d.title.trim().length > 200) errors.title = ["Не длиннее 200 символов", "200 characters at most"];
  if (d.description.length > 4000) errors.description = ["Не длиннее 4000 символов", "4000 characters at most"];
  if (d.dueDate && !DATE_RE.test(d.dueDate)) errors.dueDate = ["Дата в формате ГГГГ-ММ-ДД", "Use YYYY-MM-DD"];
  return errors;
}

function assigneeOf(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n > 0 ? n : null;
}

export function taskCreateBody(d: TaskDraft): TaskCreate {
  const body: TaskCreate = {
    title: d.title.trim(),
    description: d.description.trim() || null,
    due_date: d.dueDate || null,
    priority: d.priority,
  };
  const assignee = assigneeOf(d.assigneeId);
  if (assignee) body.assignee_id = assignee;
  if (d.clientId) body.client_id = d.clientId;
  return body;
}

/** Only changed fields; TaskPatch has no client_id, so the client is fixed after creation. */
export function taskPatchBody(task: Task, d: TaskDraft): TaskPatch {
  const patch: TaskPatch = {};
  const title = d.title.trim();
  const description = d.description.trim() || null;
  const due = d.dueDate || null;
  if (title !== task.title) patch.title = title;
  if (description !== task.description) patch.description = description;
  if (due !== task.due_date) patch.due_date = due;
  if (d.priority !== task.priority) patch.priority = d.priority;
  const assignee = assigneeOf(d.assigneeId);
  if (assignee && assignee !== task.assignee_id) patch.assignee_id = assignee;
  return patch;
}

/** The status a "mark done / reopen" button sends. */
export function toggledStatus(task: Pick<Task, "status">): TaskStatus {
  return task.status === "open" ? "done" : "open";
}
