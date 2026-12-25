/** /api/users (routers/users.py): directory for any signed-in user, the rest admin only. */
import { del, get, patch, post, type CallOptions } from "./client";
import type { Colleague, UserAdmin, UserAdminPatch, UserCreate, UserCreated } from "./types";

/** Active users for assignee pickers (any role). */
export function listUserDirectory(opts?: CallOptions): Promise<Colleague[]> {
  return get<Colleague[]>("/api/users/directory", undefined, opts);
}

export function listUsers(opts?: CallOptions): Promise<UserAdmin[]> {
  return get<UserAdmin[]>("/api/users", undefined, opts);
}

/** Returns the one-time link and the temporary password once; show them, never store them. */
export function createUser(body: UserCreate): Promise<UserCreated> {
  return post<UserCreated>("/api/users", body);
}

export function updateUser(id: number, body: UserAdminPatch): Promise<UserAdmin> {
  return patch<UserAdmin>(`/api/users/${id}`, body);
}

export function resetUserPassword(id: number): Promise<UserCreated> {
  return post<UserCreated>(`/api/users/${id}/reset-password`);
}

/** Lifts the pause after too many wrong passwords. */
export function unlockUser(id: number): Promise<UserAdmin> {
  return post<UserAdmin>(`/api/users/${id}/unlock`);
}

/** Signs the user out everywhere (an admin's own current session stays). */
export function endUserSessions(id: number): Promise<UserAdmin> {
  return del<UserAdmin>(`/api/users/${id}/sessions`);
}
