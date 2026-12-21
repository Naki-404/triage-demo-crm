import { describe, expect, it } from "vitest";
import { exportQuery, filtersFromParams, hasFilters, listQuery, paramsFromFilters, splitAction } from "./auditFilters";

describe("audit filters", () => {
  it("reads defaults from an empty address", () => {
    expect(filtersFromParams(new URLSearchParams())).toEqual({ action: "", userId: null, q: "", page: 1 });
  });

  it("reads and round-trips every filter", () => {
    const params = new URLSearchParams("action=user.created&user=3&q=role&page=2");
    const filters = filtersFromParams(params);
    expect(filters).toEqual({ action: "user.created", userId: 3, q: "role", page: 2 });
    expect(paramsFromFilters(filters)).toEqual({ action: "user.created", user: "3", q: "role", page: "2" });
  });

  it("drops values the backend would reject", () => {
    const filters = filtersFromParams(new URLSearchParams(`user=-1&page=0&q=${"x".repeat(150)}&action=${"a".repeat(80)}`));
    expect(filters.userId).toBeNull();
    expect(filters.page).toBe(1);
    expect(filters.q).toHaveLength(100);
    expect(filters.action).toHaveLength(64);
  });

  it("builds the list query with paging and the export query without it", () => {
    const filters = { action: "", userId: 5, q: "", page: 3 };
    expect(listQuery(filters)).toEqual({ user_id: 5, page: 3, page_size: 50 });
    expect(exportQuery(filters)).toEqual({ user_id: 5 });
  });

  it("knows when a filter is set", () => {
    expect(hasFilters({ action: "", userId: null, q: "", page: 4 })).toBe(false);
    expect(hasFilters({ action: "", userId: null, q: "x", page: 1 })).toBe(true);
  });

  it("splits an action into group and verb", () => {
    expect(splitAction("user.password_reset")).toEqual(["user.", "password_reset"]);
    expect(splitAction("login")).toEqual(["", "login"]);
  });
});
