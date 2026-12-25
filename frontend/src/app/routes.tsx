/**
 * The single route table: path, lazy page, sidebar group, allowed roles, stand-only flag.
 * Feature pages live at their final paths under src/features; Phase 2 workers replace those
 * files and never need to edit this table. A route a role may not open renders NotFound.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { Role } from "../api/types";

export type NavGroup = "desk" | "sales" | "reference" | "lab" | "admin";

export const NAV_GROUPS: readonly { id: NavGroup; ru: string; en: string }[] = [
  { id: "desk", ru: "Работа", en: "Desk" },
  { id: "sales", ru: "Продажи", en: "Sales" },
  { id: "reference", ru: "Справочники", en: "Reference" },
  { id: "lab", ru: "Лаборатория", en: "Lab" },
  { id: "admin", ru: "Администрирование", en: "Admin" },
];

export type AppRoute = {
  id: string;
  path: string;
  page: LazyExoticComponent<ComponentType>;
  roles: readonly Role[];
  /** Also requires stand_ui from /api/stand/public. */
  standOnly?: boolean;
  /** Present when the route has a sidebar entry. */
  nav?: { group: NavGroup; ru: string; en: string };
};

/** React.lazy for a named export, so feature pages keep named exports. */
function lazyPage<M extends Record<K, ComponentType>, K extends string>(load: () => Promise<M>, name: K): LazyExoticComponent<ComponentType> {
  return lazy(async () => ({ default: (await load())[name] }));
}

const AMV: readonly Role[] = ["admin", "manager", "viewer"];
const A: readonly Role[] = ["admin"];

function assignmentRoute(slug: string, ru: string, en: string): AppRoute {
  return { id: slug, path: `/assignments/${slug}`, roles: AMV, nav: { group: "lab", ru, en },
    page: lazyPage(() => import("../features/assignments/AssignmentPage"), "AssignmentPage") };
}

export const ROUTES: readonly AppRoute[] = [
  { id: "overview", path: "/", roles: AMV, nav: { group: "desk", ru: "Обзор", en: "Overview" },
    page: lazyPage(() => import("../features/overview/OverviewPage"), "OverviewPage") },
  { id: "clients", path: "/clients", roles: AMV, nav: { group: "desk", ru: "Клиенты", en: "Clients" },
    page: lazyPage(() => import("../features/clients/ClientsPage"), "ClientsPage") },
  { id: "client", path: "/clients/:id", roles: AMV,
    page: lazyPage(() => import("../features/clients/ClientCardPage"), "ClientCardPage") },
  { id: "contracts", path: "/contracts", roles: AMV, nav: { group: "desk", ru: "Договоры", en: "Contracts" },
    page: lazyPage(() => import("../features/contracts/ContractsPage"), "ContractsPage") },
  { id: "contract", path: "/contracts/:id", roles: AMV,
    page: lazyPage(() => import("../features/contracts/ContractPage"), "ContractPage") },
  { id: "payments", path: "/payments", roles: AMV, nav: { group: "desk", ru: "Оплаты", en: "Payments" },
    page: lazyPage(() => import("../features/payments/PaymentsPage"), "PaymentsPage") },
  { id: "schedule", path: "/schedule", roles: AMV, nav: { group: "desk", ru: "Расписание", en: "Timetable" },
    page: lazyPage(() => import("../features/schedule/SchedulePage"), "SchedulePage") },

  { id: "leads", path: "/leads", roles: AMV, nav: { group: "sales", ru: "Лиды", en: "Leads" },
    page: lazyPage(() => import("../features/leads/LeadsPage"), "LeadsPage") },
  { id: "lead", path: "/leads/:id", roles: AMV,
    page: lazyPage(() => import("../features/leads/LeadPage"), "LeadPage") },
  { id: "tasks", path: "/tasks", roles: AMV, nav: { group: "sales", ru: "Задачи", en: "Tasks" },
    page: lazyPage(() => import("../features/tasks/TasksPage"), "TasksPage") },
  { id: "task", path: "/tasks/:id", roles: AMV,
    page: lazyPage(() => import("../features/tasks/TaskPage"), "TaskPage") },

  { id: "courses", path: "/courses", roles: AMV, nav: { group: "reference", ru: "Курсы и пакеты", en: "Courses and packages" },
    page: lazyPage(() => import("../features/courses/CoursesPage"), "CoursesPage") },
  { id: "groups", path: "/groups", roles: AMV, nav: { group: "reference", ru: "Группы", en: "Groups" },
    page: lazyPage(() => import("../features/schedule/GroupsPage"), "GroupsPage") },
  { id: "group", path: "/groups/:id", roles: AMV,
    page: lazyPage(() => import("../features/schedule/GroupPage"), "GroupPage") },

  { id: "assignments", path: "/assignments", roles: AMV, nav: { group: "lab", ru: "Все задания", en: "All assignments" },
    page: lazyPage(() => import("../features/assignments/AssignmentsPage"), "AssignmentsPage") },
  { id: "assignment", path: "/assignments/:slug", roles: AMV,
    page: lazyPage(() => import("../features/assignments/AssignmentPage"), "AssignmentPage") },
  // one sidebar entry per assignment; slugs match features/assignments/registry.ts
  assignmentRoute("dl-1", "Задание 1", "Assignment 1"),
  assignmentRoute("dl-2", "Задание 2", "Assignment 2"),
  assignmentRoute("dl-3", "Задание 3", "Assignment 3"),
  assignmentRoute("dl-midterm", "Mid term", "Mid term"),
  assignmentRoute("dl-endterm", "End term", "End term"),

  { id: "stand", path: "/stand", roles: A, standOnly: true, nav: { group: "lab", ru: "Стенд", en: "Stand" },
    page: lazyPage(() => import("../features/stand/StandPage"), "StandPage") },
  { id: "security-ml", path: "/security-ml", roles: AMV, nav: { group: "lab", ru: "Безопасность и ML", en: "Security and ML" },
    page: lazyPage(() => import("../features/security-ml/SecurityMlPage"), "SecurityMlPage") },

  { id: "users", path: "/admin/users", roles: A, nav: { group: "admin", ru: "Пользователи", en: "Users" },
    page: lazyPage(() => import("../features/users/UsersPage"), "UsersPage") },
  { id: "audit", path: "/admin/audit", roles: A, nav: { group: "admin", ru: "Журнал аудита", en: "Audit log" },
    page: lazyPage(() => import("../features/audit/AuditPage"), "AuditPage") },

  { id: "profile", path: "/profile", roles: AMV,
    page: lazyPage(() => import("../features/profile/ProfilePage"), "ProfilePage") },
];

/** Old addresses that still work. */
export const REDIRECTS: readonly { from: string; to: string }[] = [{ from: "/deep-learning", to: "/assignments/dl-1" }];

/** Whether a role may open a route (and the stand UI is on for stand-only routes). */
export function routeAllowed(route: Pick<AppRoute, "roles" | "standOnly">, role: Role | null | undefined, standUi: boolean): boolean {
  if (!role || !route.roles.includes(role)) return false;
  return !route.standOnly || standUi;
}

export type NavSection = { id: NavGroup; ru: string; en: string; items: { id: string; path: string; ru: string; en: string }[] };

/** Sidebar sections for a role, in NAV_GROUPS order; empty groups are left out. */
export function navFor(role: Role | null | undefined, standUi: boolean): NavSection[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: ROUTES.filter((r) => r.nav?.group === group.id && routeAllowed(r, role, standUi)).map((r) => ({
      id: r.id,
      path: r.path,
      ru: r.nav?.ru ?? r.id,
      en: r.nav?.en ?? r.id,
    })),
  })).filter((section) => section.items.length > 0);
}

export function routeById(id: string): AppRoute | undefined {
  return ROUTES.find((r) => r.id === id);
}
