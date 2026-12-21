/** /api/tasks (routers/tasks.py). Non-admins see tasks assigned to or created by them; others are 404. */
import { del, get, patch, post, type CallOptions } from "./client";
import type { Task, TaskComment, TaskCreate, TaskPatch, TaskStatus } from "./types";

export type TaskListQuery = { scope?: "mine" | "all"; status?: TaskStatus; client_id?: number; overdue?: boolean };

export function listTasks(query: TaskListQuery = {}, opts?: CallOptions): Promise<Task[]> {
  return get<Task[]>("/api/tasks", { scope: query.scope ?? "mine", status: query.status, client_id: query.client_id, overdue: query.overdue }, opts);
}

export function getTask(id: number, opts?: CallOptions): Promise<Task> {
  return get<Task>(`/api/tasks/${id}`, undefined, opts);
}

export function createTask(body: TaskCreate): Promise<Task> {
  return post<Task>("/api/tasks", body);
}

export function updateTask(id: number, body: TaskPatch): Promise<Task> {
  return patch<Task>(`/api/tasks/${id}`, body);
}

/** DELETE: only the author or an admin (see canDeleteTask in app/session). */
export function deleteTask(id: number): Promise<void> {
  return del<void>(`/api/tasks/${id}`);
}

/**
 * Comments take a Task the user already received from the API, not a bare id, so they are
 * only requested for tasks the user can see.
 */
export function listTaskComments(task: Pick<Task, "id">, opts?: CallOptions): Promise<TaskComment[]> {
  return get<TaskComment[]>(`/api/tasks/${task.id}/comments`, undefined, opts);
}

export function addTaskComment(task: Pick<Task, "id">, body: string): Promise<TaskComment> {
  return post<TaskComment>(`/api/tasks/${task.id}/comments`, { body });
}
