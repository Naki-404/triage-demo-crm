import { describe, expect, it } from "vitest";
import { pageFrom, positiveInt, queryFrom, withChanges } from "./params";

describe("positiveInt", () => {
  it("accepts digits only", () => {
    expect(positiveInt("42")).toBe(42);
    expect(positiveInt("007")).toBe(7);
    expect(positiveInt("999999999")).toBe(999_999_999);
  });
  it("rejects everything Number() would quietly accept", () => {
    for (const raw of ["1e3", "0x10", " 7", "7 ", "-1", "+3", "1.0", "1.5", "Infinity", ""]) {
      expect(positiveInt(raw), raw).toBeNull();
    }
    expect(positiveInt(null)).toBeNull();
    expect(positiveInt(undefined)).toBeNull();
  });
  it("rejects zero and values longer than 9 digits", () => {
    expect(positiveInt("0")).toBeNull();
    expect(positiveInt("000")).toBeNull();
    expect(positiveInt("1234567890")).toBeNull();
  });
});

describe("list params", () => {
  it("reads a valid page or falls back to 1", () => {
    expect(pageFrom(new URLSearchParams("page=3"))).toBe(3);
    expect(pageFrom(new URLSearchParams("page=0"))).toBe(1);
    expect(pageFrom(new URLSearchParams("page=abc"))).toBe(1);
    expect(pageFrom(new URLSearchParams("page=2e1"))).toBe(1);
    expect(pageFrom(new URLSearchParams(""))).toBe(1);
  });
  it("trims the search and caps it at the backend limit", () => {
    expect(queryFrom(new URLSearchParams("q=%20%20"))).toBeUndefined();
    expect(queryFrom(new URLSearchParams("q=%20ДГ-12%20"))).toBe("ДГ-12");
    expect(queryFrom(new URLSearchParams(`q=${"x".repeat(150)}`))?.length).toBe(100);
  });
  it("resets the page when a filter changes and removes empty keys", () => {
    const next = withChanges(new URLSearchParams("status=active&page=4&q=abc"), { status: null, overdue: "1" });
    expect(next.toString()).toBe("q=abc&overdue=1");
  });
  it("keeps the filters when only the page changes", () => {
    expect(withChanges(new URLSearchParams("status=active"), { page: "2" }).toString()).toBe("status=active&page=2");
  });
});
