import { describe, expect, it } from "vitest";
import { bilingualOf, rowOf } from "./labels";

const TABLE: Readonly<Record<string, { ru: string; en: string; tone: string }>> = { paid: { ru: "Оплачено", en: "Paid", tone: "ok" } };

describe("rowOf", () => {
  it("finds known keys", () => {
    expect(rowOf(TABLE, "paid")?.en).toBe("Paid");
  });
  it("gives undefined for unknown keys and prototype names", () => {
    expect(rowOf(TABLE, "chargeback")).toBeUndefined();
    expect(rowOf(TABLE, "constructor")).toBeUndefined();
    expect(rowOf(TABLE, "__proto__")).toBeUndefined();
  });
});

describe("bilingualOf", () => {
  it("falls back to the raw value with the given extra fields", () => {
    expect(bilingualOf(TABLE, "chargeback", { tone: "neutral" })).toEqual({ ru: "chargeback", en: "chargeback", tone: "neutral" });
    expect(bilingualOf(TABLE, "paid", { tone: "neutral" }).ru).toBe("Оплачено");
  });
});
