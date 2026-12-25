import { describe, expect, it } from "vitest";
import { NAV_GROUPS, REDIRECTS, ROUTES, navFor, routeAllowed, routeById } from "./routes";

function route(id: string) {
  const r = routeById(id);
  if (!r) throw new Error(`no route ${id}`);
  return r;
}

describe("route table", () => {
  it("has unique ids and paths", () => {
    expect(new Set(ROUTES.map((r) => r.id)).size).toBe(ROUTES.length);
    expect(new Set(ROUTES.map((r) => r.path)).size).toBe(ROUTES.length);
  });

  it("keeps users and audit admin-only", () => {
    for (const id of ["users", "audit"]) {
      expect(route(id).roles).toEqual(["admin"]);
      expect(routeAllowed(route(id), "admin", false)).toBe(true);
      expect(routeAllowed(route(id), "manager", true)).toBe(false);
      expect(routeAllowed(route(id), "viewer", true)).toBe(false);
    }
  });

  it("opens the stand only for an admin with stand_ui on", () => {
    const stand = route("stand");
    expect(stand.standOnly).toBe(true);
    expect(routeAllowed(stand, "admin", true)).toBe(true);
    expect(routeAllowed(stand, "admin", false)).toBe(false);
    expect(routeAllowed(stand, "manager", true)).toBe(false);
    expect(routeAllowed(stand, "viewer", true)).toBe(false);
  });

  it("lets every role open the desk, sales, assignments, security-ml and profile", () => {
    for (const id of ["overview", "clients", "client", "contracts", "payments", "schedule", "leads", "tasks", "courses", "groups", "group", "assignments", "assignment", "security-ml", "profile"]) {
      for (const role of ["admin", "manager", "viewer"] as const) expect(routeAllowed(route(id), role, false)).toBe(true);
    }
  });

  it("allows nothing without a user", () => {
    for (const r of ROUTES) expect(routeAllowed(r, null, true)).toBe(false);
  });

  it("keeps the old Deep Learning address working", () => {
    expect(REDIRECTS).toContainEqual({ from: "/deep-learning", to: "/assignments/dl-1" });
  });
});

describe("sidebar", () => {
  const paths = (role: "admin" | "manager" | "viewer", standUi: boolean) => navFor(role, standUi).flatMap((s) => s.items.map((i) => i.path));

  it("shows a viewer no admin or stand entries", () => {
    const p = paths("viewer", true);
    expect(p).not.toContain("/admin/users");
    expect(p).not.toContain("/admin/audit");
    expect(p).not.toContain("/stand");
    expect(p).toContain("/security-ml");
  });

  it("hides the stand from an admin when stand_ui is off", () => {
    expect(paths("admin", false)).not.toContain("/stand");
    expect(paths("admin", true)).toContain("/stand");
  });

  it("orders groups as in NAV_GROUPS and drops empty ones", () => {
    const order = NAV_GROUPS.map((g) => g.id);
    const adminGroups = navFor("admin", true).map((s) => s.id);
    expect(adminGroups).toEqual(order);
    expect(navFor("manager", true).map((s) => s.id)).not.toContain("admin");
  });

  it("never lists detail routes", () => {
    for (const id of ["client", "contract", "lead", "task", "group", "assignment", "profile"]) {
      expect(paths("admin", true)).not.toContain(route(id).path);
    }
  });
});
