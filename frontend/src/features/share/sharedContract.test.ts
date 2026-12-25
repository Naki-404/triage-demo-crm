import { describe, expect, it } from "vitest";
import type { SharedContract } from "../../api/types";
import { isLate, linkQuery, nextInstallment, owesMoney } from "./sharedContract";

const TODAY = new Date(2026, 11, 24);
const row = (seq: number, due_date: string, status: SharedContract["schedule"][number]["status"]) => ({ seq, due_date, amount_kzt: "100000.00", status });

describe("link of the client's page", () => {
  it("reads the signature and the expiry from the fragment", () => {
    expect(linkQuery("#exp=1800000000&sig=abc")).toEqual({ sig: "abc", exp: "1800000000" });
    expect(linkQuery("#sig=abc")).toEqual({ sig: "abc", exp: null });
  });

  it("has nothing to ask for without a signature", () => {
    expect(linkQuery("")).toBeNull();
    expect(linkQuery("#exp=1800000000")).toBeNull();
    expect(linkQuery("#sig=")).toBeNull();
  });
});

describe("what is due", () => {
  it("counts an open installment as late from the day after its date", () => {
    expect(isLate(row(1, "2026-12-23", "scheduled"), "active", TODAY)).toBe(true);
    expect(isLate(row(1, "2026-12-24", "scheduled"), "active", TODAY)).toBe(false);
    expect(isLate(row(1, "2026-12-01", "paid"), "active", TODAY)).toBe(false);
  });

  it("asks for nothing on a cancelled contract", () => {
    const late = row(1, "2026-12-01", "overdue");
    expect(isLate(late, "cancelled", TODAY)).toBe(false);
    expect(nextInstallment({ status: "cancelled", schedule: [late] })).toBeNull();
  });

  it("shows a sum to pay only for an agreed contract", () => {
    expect((["draft", "active", "completed", "cancelled"] as const).filter(owesMoney)).toEqual(["active", "completed"]);
  });

  it("offers the first installment that is not paid", () => {
    const schedule = [row(1, "2026-11-01", "paid"), row(2, "2026-12-01", "overdue"), row(3, "2027-01-01", "scheduled")];
    expect(nextInstallment({ status: "active", schedule })?.seq).toBe(2);
    expect(nextInstallment({ status: "active", schedule: [] })).toBeNull();
  });
});
