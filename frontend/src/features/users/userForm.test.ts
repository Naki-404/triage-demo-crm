import { describe, expect, it } from "vitest";
import type { UserAdmin } from "../../api/types";
import { asRole, createBody, draftFromUser, emptyDraft, endsSessions, hasErrors, matchesUser, patchBody, validateDraft } from "./userForm";

const manager: UserAdmin = {
  id: 7,
  username: "aigerim",
  email: "aigerim@bilim.kz",
  role: "manager",
  is_active: true,
  max_discount_pct: 15,
  full_name: "Айгерім Сейтқали",
  phone: null,
  clients_count: 12,
  open_tasks: 3,
  open_sessions: 0,
  locked_until: null,
  created_at: "2026-09-01T09:00:00Z",
};

describe("validateDraft", () => {
  it("accepts a complete new user", () => {
    const draft = { ...emptyDraft(), username: "Daniyar.K", email: "daniyar@bilim.kz" };
    expect(validateDraft(draft, "create")).toEqual({});
  });

  it("rejects a user name the backend would refuse", () => {
    for (const username of ["ab", "1abc", "has space", "кирилл", "a".repeat(33)]) {
      expect(validateDraft({ ...emptyDraft(), username, email: "x@y.kz" }, "create").username).toBeDefined();
    }
  });

  it("does not check the user name when editing", () => {
    const draft = { ...draftFromUser(manager), username: "" };
    expect(hasErrors(validateDraft(draft, "edit"))).toBe(false);
  });

  it("needs an e-mail and a discount from 0 to 100", () => {
    const errors = validateDraft({ ...emptyDraft(), username: "dana", email: "nope", max_discount_pct: "101" }, "create");
    expect(errors.email).toBeDefined();
    expect(errors.max_discount_pct).toBeDefined();
  });

  it("ignores the discount for an administrator", () => {
    const draft = { ...emptyDraft(), username: "root2", email: "a@b.kz", role: "admin" as const, max_discount_pct: "x" };
    expect(validateDraft(draft, "create")).toEqual({});
  });
});

describe("createBody", () => {
  it("lower-cases the user name and drops empty optional fields", () => {
    const body = createBody({ ...emptyDraft(), username: " Dana.N ", email: " dana@bilim.kz ", max_discount_pct: "20" });
    expect(body).toEqual({ username: "dana.n", email: "dana@bilim.kz", role: "manager", max_discount_pct: 20 });
  });

  it("does not send a discount for an administrator", () => {
    const body = createBody({ ...emptyDraft(), username: "boss", email: "b@b.kz", role: "admin" });
    expect(body).not.toHaveProperty("max_discount_pct");
  });
});

describe("patchBody", () => {
  it("is empty when nothing changed", () => {
    expect(patchBody(manager, draftFromUser(manager), { self: false })).toEqual({});
  });

  it("sends only the changed fields", () => {
    const draft = { ...draftFromUser(manager), role: "viewer" as const, phone: "+7 701 000 00 00", full_name: "  " };
    expect(patchBody(manager, draft, { self: false })).toEqual({ role: "viewer", phone: "+7 701 000 00 00", full_name: null });
  });

  it("never sends role or is_active for the admin's own row", () => {
    const self = { ...manager, role: "admin" as const, max_discount_pct: 100 };
    const draft = { ...draftFromUser(self), role: "viewer" as const, is_active: false, email: "new@bilim.kz" };
    expect(patchBody(self, draft, { self: true })).toEqual({ email: "new@bilim.kz" });
  });

  it("drops the discount when the user becomes an administrator", () => {
    const draft = { ...draftFromUser(manager), role: "admin" as const, max_discount_pct: "50" };
    expect(patchBody(manager, draft, { self: false })).toEqual({ role: "admin" });
  });
});

describe("helpers", () => {
  it("knows which changes end the user's sessions", () => {
    expect(endsSessions({ role: "viewer" })).toBe(true);
    expect(endsSessions({ is_active: false })).toBe(true);
    expect(endsSessions({ is_active: true, email: "a@b.kz" })).toBe(false);
  });

  it("matches the list filter on login, name and e-mail", () => {
    expect(matchesUser(manager, "СЕЙТ")).toBe(true);
    expect(matchesUser(manager, "bilim.kz")).toBe(true);
    expect(matchesUser(manager, "zzz")).toBe(false);
    expect(matchesUser(manager, "  ")).toBe(true);
  });

  it("reads a role back from a select value", () => {
    expect(asRole("viewer")).toBe("viewer");
    expect(asRole("root")).toBeNull();
  });
});
