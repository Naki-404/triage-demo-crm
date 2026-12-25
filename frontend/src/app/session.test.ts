import { describe, expect, it } from "vitest";
import type { Role } from "../api/types";
import { ACTIONS, canDeleteTask, canRole, type Action } from "./session";

const ALL: readonly Role[] = ["admin", "manager", "viewer"];
const WRITERS: readonly Role[] = ["admin", "manager"];
const ADMIN: readonly Role[] = ["admin"];

/** Expected role sets, written out from the backend require_roles() rules. */
const EXPECTED: Record<Action, readonly Role[]> = {
  "clients.read": ALL,
  "clients.write": WRITERS,
  "clients.export": WRITERS,
  "clients.tax": WRITERS,
  "notes.write": WRITERS,
  "documents.write": WRITERS,
  "contracts.write": WRITERS,
  "refunds.create": WRITERS,
  "refunds.over_limit": ADMIN,
  "catalog.manage": ADMIN,
  "schedule.read": ALL,
  "schedule.manage": ADMIN,
  "schedule.seat": WRITERS,
  "leads.read": ALL,
  "leads.write": WRITERS,
  "leads.export": WRITERS,
  "tasks.read": ALL,
  "tasks.write": WRITERS,
  "tasks.comment": WRITERS,
  "users.manage": ADMIN,
  "audit.read": ADMIN,
  "stand.use": ADMIN,
  "ml.status": ALL,
  "ml.score": ADMIN,
  "profile.edit": ALL,
  "profile.webhook_test": WRITERS,
  "assignments.read": ALL,
};

describe("can() matrix", () => {
  it("covers every action", () => {
    expect([...ACTIONS].sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const action of Object.keys(EXPECTED) as Action[]) {
    for (const role of ALL) {
      const allowed = EXPECTED[action].includes(role);
      it(`${role} ${allowed ? "may" : "may not"} ${action}`, () => {
        expect(canRole(role, action, { standUi: true })).toBe(allowed);
      });
    }
  }

  it("denies everything without a user", () => {
    for (const action of ACTIONS) expect(canRole(null, action, { standUi: true })).toBe(false);
  });

  it("needs stand_ui for the stand even as admin", () => {
    expect(canRole("admin", "stand.use", { standUi: false })).toBe(false);
    expect(canRole("admin", "stand.use", { standUi: true })).toBe(true);
  });

  it("a viewer never gets the tax lookup or any write", () => {
    expect(canRole("viewer", "clients.tax")).toBe(false);
    for (const action of ACTIONS.filter((a) => /\.(write|comment|export|create|tax|manage|score)$/.test(a))) {
      expect(canRole("viewer", action, { standUi: true })).toBe(false);
    }
  });
});

describe("canDeleteTask", () => {
  const task = { created_by: 7 };
  it("lets the author delete", () => expect(canDeleteTask({ id: 7, role: "manager" }, task)).toBe(true));
  it("lets an admin delete anyone's task", () => expect(canDeleteTask({ id: 1, role: "admin" }, task)).toBe(true));
  it("refuses another manager", () => expect(canDeleteTask({ id: 8, role: "manager" }, task)).toBe(false));
  it("refuses a viewer even as author", () => expect(canDeleteTask({ id: 7, role: "viewer" }, task)).toBe(false));
  it("refuses without a user", () => expect(canDeleteTask(null, task)).toBe(false));
});
