import { describe, expect, it } from "vitest";
import { checkDraft, fieldOfLoc, firstErrorField, PRESETS, type FeatureDraft } from "./featureForm";

const typical: FeatureDraft = { ...PRESETS.typical };

function errorsOf(patch: Partial<FeatureDraft>) {
  const r = checkDraft({ ...typical, ...patch });
  return r.ok ? {} : r.errors;
}

describe("checkDraft", () => {
  it("turns a valid draft into the vector the backend expects", () => {
    expect(checkDraft(typical)).toEqual({
      ok: true,
      value: { method: "GET", route: "/api/customers", status: 200, latency_ms: 25, response_bytes: 2048, role: "manager", hour: 6 },
    });
  });

  it("accepts both presets, including the suspicious one from the backend tests", () => {
    expect(checkDraft({ ...PRESETS.suspicious }).ok).toBe(true);
  });

  it("accepts the edges of every range (contract.py)", () => {
    const r = checkDraft({ ...typical, status: "599", latency_ms: "3600000", response_bytes: String(10 * 1024 ** 3), hour: "0" });
    expect(r.ok).toBe(true);
    expect(checkDraft({ ...typical, status: "100", latency_ms: "0", response_bytes: "0", hour: "23" }).ok).toBe(true);
  });

  it.each([
    ["status", "99"],
    ["status", "600"],
    ["status", "200.5"],
    ["latency_ms", "-1"],
    ["latency_ms", "3600000.1"],
    ["response_bytes", String(10 * 1024 ** 3 + 1)],
    ["response_bytes", "1.5"],
    ["hour", "24"],
    ["hour", "-1"],
    ["status", ""],
    ["latency_ms", "NaN"],
    ["latency_ms", "Infinity"],
    ["latency_ms", "1e3"],
  ] as const)("rejects %s = %s", (field, value) => {
    expect(errorsOf({ [field]: value })[field]).toBeDefined();
  });

  it("takes a decimal comma for latency", () => {
    const r = checkDraft({ ...typical, latency_ms: "12,5" });
    expect(r.ok && r.value.latency_ms).toBe(12.5);
  });

  it.each([
    "/api/customers?q=secret",
    "/api/customers/%2e",
    "/api/customers list",
    "api/customers",
    "",
    `/${"a".repeat(200)}`,
  ])("rejects the route %j", (route) => {
    expect(errorsOf({ route }).route).toBeDefined();
  });

  it.each(["/api/customers/{client_id}", "/api/files/{path:path}", "<unmatched>", "/"])("accepts the route %j", (route) => {
    expect(errorsOf({ route }).route).toBeUndefined();
  });

  it("rejects a method or role outside the contract", () => {
    expect(errorsOf({ method: "TRACE" as FeatureDraft["method"] }).method).toBeDefined();
    expect(errorsOf({ role: "root" as FeatureDraft["role"] }).role).toBeDefined();
  });

  it("gives every error in both languages", () => {
    const e = errorsOf({ hour: "24" }).hour;
    expect(e?.ru).toMatch(/23/);
    expect(e?.en).toMatch(/23/);
  });
});

describe("focus and server errors", () => {
  it("focuses the first wrong field in form order", () => {
    const r = checkDraft({ ...typical, hour: "99", status: "1" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(firstErrorField(r.errors)).toBe("status");
    expect(firstErrorField({})).toBeNull();
  });

  it("maps a server 422 loc to a form field", () => {
    expect(fieldOfLoc(["hour"])).toBe("hour");
    expect(fieldOfLoc(["body", "latency_ms"])).toBe("latency_ms");
    expect(fieldOfLoc(["user_id"])).toBeNull();
    expect(fieldOfLoc([])).toBeNull();
  });
});
