import { describe, expect, it } from "vitest";
import type { Task } from "../../api/types";
import { canDeleteTask } from "../../app/permissions";
import {
  emptyTaskDraft,
  parseTaskFilters,
  priorityLabel,
  TASK_PRIORITIES,
  taskCreateBody,
  taskFiltersToParams,
  taskListQuery,
  taskPatchBody,
  taskStatusLabel,
  taskStatusTone,
  taskToDraft,
  toggledStatus,
  validateTaskDraft,
} from "./taskModel";

const task: Task = {
  id: 11,
  title: "Позвонить",
  description: null,
  due_date: "2026-12-01",
  priority: "high",
  status: "open",
  client_id: 4,
  client_name: "Ерлан",
  assignee_id: 2,
  assignee_name: "manager",
  created_by: 2,
  created_at: "2026-11-30T09:00:00Z",
  completed_at: null,
  overdue: true,
  comments_count: 1,
};

describe("task filters", () => {
  it("defaults to my tasks with no filters", () => {
    const f = parseTaskFilters(new URLSearchParams());
    expect(f).toEqual({ scope: "mine", status: null, overdue: false, clientId: null });
    expect(taskFiltersToParams(f).toString()).toBe("");
    expect(taskListQuery(f)).toEqual({ scope: "mine", status: undefined, overdue: undefined, client_id: undefined });
  });

  it("parses scope, status, overdue and client and ignores junk", () => {
    const f = parseTaskFilters(new URLSearchParams("scope=all&status=done&overdue=true&client_id=42"));
    expect(f).toEqual({ scope: "all", status: "done", overdue: true, clientId: 42 });
    expect(parseTaskFilters(new URLSearchParams("scope=everyone&status=x&client_id=1e3"))).toEqual({
      scope: "mine", status: null, overdue: false, clientId: null,
    });
    expect(parseTaskFilters(new URLSearchParams("client_id=-1")).clientId).toBeNull();
  });

  it("does not combine overdue with a status (overdue means open)", () => {
    const q = taskListQuery({ scope: "all", status: "done", overdue: true, clientId: 3 });
    expect(q).toEqual({ scope: "all", status: undefined, overdue: true, client_id: 3 });
  });
});

describe("task labels", () => {
  it("shows an open past-due task as overdue", () => {
    expect(taskStatusLabel(task, "ru")).toBe("Просрочена");
    expect(taskStatusTone(task)).toBe("danger");
    expect(taskStatusLabel({ status: "done", overdue: false }, "en")).toBe("Done");
    expect(taskStatusLabel({ status: "open", overdue: false }, "en")).toBe("Open");
  });

  it("labels every priority", () => {
    for (const p of TASK_PRIORITIES) expect(priorityLabel(p, "ru")).not.toBe(p);
  });

  it("toggles status", () => {
    expect(toggledStatus({ status: "open" })).toBe("done");
    expect(toggledStatus({ status: "done" })).toBe("open");
  });
});

describe("task forms", () => {
  it("requires a title and a valid date", () => {
    expect(Object.keys(validateTaskDraft(emptyTaskDraft()))).toEqual(["title"]);
    expect(Object.keys(validateTaskDraft({ ...emptyTaskDraft(), title: "x", dueDate: "01.12.2026" }))).toEqual(["dueDate"]);
  });

  it("creates for me by default and with a client when one is picked", () => {
    expect(taskCreateBody({ ...emptyTaskDraft(), title: " Позвонить " })).toEqual({
      title: "Позвонить", description: null, due_date: null, priority: "normal",
    });
    const body = taskCreateBody({ ...emptyTaskDraft({ id: 4, name: "Ерлан" }), title: "x", assigneeId: "5", dueDate: "2027-01-10" });
    expect(body).toEqual({ title: "x", description: null, due_date: "2027-01-10", priority: "normal", assignee_id: 5, client_id: 4 });
  });

  it("patches only changed fields and never a client", () => {
    expect(taskPatchBody(task, taskToDraft(task))).toEqual({});
    const patch = taskPatchBody(task, { ...taskToDraft(task), title: "Перезвонить", dueDate: "", assigneeId: "3", clientId: 99 });
    expect(patch).toEqual({ title: "Перезвонить", due_date: null, assignee_id: 3 });
  });
});

describe("delete and comment rules", () => {
  it("lets only the author or an admin delete", () => {
    expect(canDeleteTask({ id: 2, role: "manager" }, task)).toBe(true);
    expect(canDeleteTask({ id: 3, role: "manager" }, task)).toBe(false);
    expect(canDeleteTask({ id: 1, role: "admin" }, task)).toBe(true);
    expect(canDeleteTask({ id: 2, role: "viewer" }, task)).toBe(false);
  });

  it("requests comments only with a received Task object, never from the route id", () => {
    const page = import.meta.glob("./TaskPage.tsx", { query: "?raw", import: "default", eager: true })["./TaskPage.tsx"] as string;
    const calls = page.match(/listTaskComments\(([^,)]+)/g) ?? [];
    expect(calls).toEqual(["listTaskComments(task"]);
    expect(page).not.toMatch(/listTaskComments\(\{/);
    expect(page).not.toMatch(/listTaskComments\(\s*(taskId|id|params)/);
  });
});
