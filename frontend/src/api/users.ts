/** /api/users (routers/users.py): directory for any signed-in user, the rest admin only. */
import { get, patch, post, type CallOptions } from "./client";
import type { User, UserAdmin, UserAdminPatch, UserCreate, UserCreated } from "./types";

/** Active users for assignee pickers (any role). */
export function listUserDirectory(opts?: CallOptions): Promise<User[]> {
  return get<User[]>("/api/users/directory", undefined, opts);
}

export function listUsers(opts?: CallOptions): Promise<UserAdmin[]> {
  return get<UserAdmin[]>("/api/users", undefined, opts);
}

/** Returns the temporary password once; show it, never store it. */
export function createUser(body: UserCreate): Promise<UserCreated> {
  return post<UserCreated>("/api/users", body);
}

export function updateUser(id: number, body: UserAdminPatch): Promise<UserAdmin> {
  return patch<UserAdmin>(`/api/users/${id}`, body);
}

export function resetUserPassword(id: number): Promise<UserCreated> {
  return post<UserCreated>(`/api/users/${id}/reset-password`);
}
