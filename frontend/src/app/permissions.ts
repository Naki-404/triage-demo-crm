/**
 * What each role may do, mirroring the backend require_roles() rules (PLAN.md inventory).
 * The UI hides what a role cannot do, so the SPA never makes a call that ends in 403 (stand noise).
 * Row-level rules (a manager only sees own clients) stay on the server; these are role gates.
 */
import type { Role, Task, User } from "../api/types";

const A: readonly Role[] = ["admin"];
const AM: readonly Role[] = ["admin", "manager"];
const AMV: readonly Role[] = ["admin", "manager", "viewer"];

export const PERMISSIONS = {
  /** clients list, card, notes, documents, enrollments, contracts: read */
  "clients.read": AMV,
  /** create / edit a client, enroll, create a contract, plan installments */
  "clients.write": AM,
  "clients.export": AM,
  /** GET /customers/{id}/tax: never called for a viewer */
  "clients.tax": AM,
  "notes.write": AM,
  "documents.write": AM,
  /** sign, take a payment, 1C export, share link */
  "contracts.write": AM,
  "refunds.create": AM,
  /** refunds above MANAGER_REFUND_LIMIT_KZT */
  "refunds.over_limit": A,
  /** create, edit and withdraw courses and packages */
  "catalog.manage": A,
  "schedule.read": AMV,
  /** groups and lessons */
  "schedule.manage": A,
  /** give a client a seat in a group */
  "schedule.seat": AM,
  "leads.read": AMV,
  "leads.write": AM,
  "leads.export": AM,
  "tasks.read": AMV,
  "tasks.write": AM,
  "tasks.comment": AM,
  "users.manage": A,
  "audit.read": A,
  /** also needs stand_ui from /api/stand/public */
  "stand.use": A,
  "ml.status": AMV,
  "ml.score": A,
  "profile.edit": AMV,
  "profile.webhook_test": AM,
  "assignments.read": AMV,
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof PERMISSIONS;
export const ACTIONS = Object.keys(PERMISSIONS) as Action[];

export type PermissionContext = { standUi: boolean };

/** Pure role check; `stand.use` additionally needs the stand UI to be enabled. */
export function canRole(role: Role | null | undefined, action: Action, ctx: PermissionContext = { standUi: false }): boolean {
  if (!role) return false;
  const roles: readonly Role[] = PERMISSIONS[action];
  if (!roles.includes(role)) return false;
  if (action === "stand.use") return ctx.standUi;
  return true;
}

/** DELETE /api/tasks/{id}: the author or an admin (viewers cannot write at all). */
export function canDeleteTask(user: Pick<User, "id" | "role"> | null, task: Pick<Task, "created_by">): boolean {
  if (!user || user.role === "viewer") return false;
  return user.role === "admin" || task.created_by === user.id;
}
