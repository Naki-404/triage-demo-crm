import { describe, expect, it } from "vitest";
import { profileBody } from "../../api/auth";
import type { User } from "../../api/types";
import { deviceLabel, passwordProblem, profileChanges, profileDraft, validateProfile, webhookChange } from "./profileForm";

const user: User = {
  id: 2,
  username: "manager",
  email: "manager@bilim.kz",
  role: "manager",
  is_active: true,
  max_discount_pct: 10,
  full_name: "Ерлан Ахметов",
  phone: null,
  webhook_url: null,
};

describe("profileChanges", () => {
  it("is empty for an untouched draft", () => {
    expect(profileChanges(user, profileDraft(user))).toEqual({});
  });

  it("sends only changed contact fields and clears with null", () => {
    const draft = { ...profileDraft(user), full_name: " ", phone: "+7 701 111 22 33" };
    expect(profileChanges(user, draft)).toEqual({ full_name: null, phone: "+7 701 111 22 33" });
  });

  it("never yields a role, even from a draft that smuggles one", () => {
    const smuggled = { ...profileDraft(user), email: "new@bilim.kz", role: "admin" };
    const body = profileBody(profileChanges(user, smuggled));
    expect(body).toEqual({ email: "new@bilim.kz" });
    expect(body).not.toHaveProperty("role");
  });
});

describe("validateProfile", () => {
  it("needs an e-mail", () => {
    expect(validateProfile({ ...profileDraft(user), email: "nope" }).email).toBeDefined();
    expect(validateProfile(profileDraft(user))).toEqual({});
  });
});

describe("webhookChange", () => {
  it("returns null when the URL did not change", () => {
    expect(webhookChange(user, "  ")).toBeNull();
  });

  it("passes any URL through for the server to judge, and clears with null", () => {
    expect(webhookChange(user, " http://10.0.0.5/hook ")).toEqual({ webhook_url: "http://10.0.0.5/hook" });
    expect(webhookChange({ ...user, webhook_url: "https://a.kz" }, "")).toEqual({ webhook_url: null });
  });
});

describe("passwordProblem", () => {
  const ok = { current: "old-pass-1", next: "steppe-ledger-7", confirm: "steppe-ledger-7" };

  it("accepts a good new password", () => {
    expect(passwordProblem(ok, "manager")).toBeNull();
  });

  it.each([
    [{ ...ok, current: "" }, "current"],
    [{ ...ok, next: "short1", confirm: "short1" }, "next"],
    [{ ...ok, next: "onlyletterslong", confirm: "onlyletterslong" }, "next"],
    [{ ...ok, next: "my-manager-01", confirm: "my-manager-01" }, "next"],
    [{ ...ok, confirm: "other-pass-9" }, "confirm"],
  ])("flags %j on the %s field", (input, field) => {
    expect(passwordProblem(input, "manager")?.field).toBe(field);
  });

  it("counts Cyrillic letters, as the server does", () => {
    expect(passwordProblem({ current: "x", next: "пароль-степь-2", confirm: "пароль-степь-2" }, "manager")).toBeNull();
  });
});

describe("deviceLabel", () => {
  it("names common browsers and systems", () => {
    const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    const edge = `${chrome} Edg/131.0.0.0`;
    const firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
    expect(deviceLabel(chrome)).toBe("Chrome 131 · Windows");
    expect(deviceLabel(edge)).toBe("Edge 131 · Windows");
    expect(deviceLabel(firefox)).toBe("Firefox 133 · Linux");
  });

  it("falls back to the raw text or a dash", () => {
    expect(deviceLabel("python-httpx/0.27")).toBe("python-httpx/0.27");
    expect(deviceLabel(null)).toBe("—");
  });
});
