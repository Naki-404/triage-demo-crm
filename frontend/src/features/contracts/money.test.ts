import { describe, expect, it } from "vitest";
import { MANAGER_REFUND_LIMIT_KZT, type ContractDetail, type InstallmentRow } from "../../api/types";
import { installmentLabel, isContractStatus, isPaymentMethod, PAYMENT_METHODS } from "./labels";
import {
  canTakePayment,
  isRefundable,
  outstanding,
  paidShare,
  parseAmount,
  paymentsWithRefunds,
  refundableRest,
  refundOverLimit,
  suggestedPayment,
} from "./money";

function inst(seq: number, status: InstallmentRow["status"], amount: string, overdue = false): InstallmentRow {
  return { id: seq, seq, due_date: `2026-0${seq}-10`, amount_kzt: amount, status, overdue };
}

describe("paidShare", () => {
  it("rounds to a whole percent", () => {
    expect(paidShare({ paid_kzt: "100000.00", total_kzt: "300000.00" })).toBe(33);
  });
  it("stays within 0..100", () => {
    expect(paidShare({ paid_kzt: "400000", total_kzt: "300000" })).toBe(100);
    expect(paidShare({ paid_kzt: "-5", total_kzt: "300000" })).toBe(0);
  });
  it("is 0 for a zero total", () => {
    expect(paidShare({ paid_kzt: "0", total_kzt: "0" })).toBe(0);
  });
});

describe("outstanding and canTakePayment", () => {
  it("never goes below zero", () => {
    expect(outstanding({ paid_kzt: "350000", total_kzt: "300000" })).toBe(0);
    expect(outstanding({ paid_kzt: "100000", total_kzt: "300000" })).toBe(200000);
  });
  it("needs an active contract with something left", () => {
    expect(canTakePayment({ status: "active", paid_kzt: "0", total_kzt: "100" })).toBe(true);
    expect(canTakePayment({ status: "active", paid_kzt: "100", total_kzt: "100" })).toBe(false);
    expect(canTakePayment({ status: "draft", paid_kzt: "0", total_kzt: "100" })).toBe(false);
  });
});

describe("suggestedPayment", () => {
  const base: Pick<ContractDetail, "paid_kzt" | "total_kzt" | "installments"> = { paid_kzt: "100000", total_kzt: "300000", installments: [] };
  it("offers the next open installment", () => {
    const c = { ...base, installments: [inst(1, "paid", "100000"), inst(2, "overdue", "100000"), inst(3, "scheduled", "100000")] };
    expect(suggestedPayment(c)).toBe(100000);
  });
  it("offers the whole rest without a schedule", () => {
    expect(suggestedPayment(base)).toBe(200000);
  });
  it("never offers more than the rest", () => {
    const c = { ...base, paid_kzt: "250000", installments: [inst(3, "scheduled", "100000")] };
    expect(suggestedPayment(c)).toBe(50000);
  });
});

describe("parseAmount", () => {
  it("accepts spaces and a decimal comma", () => {
    expect(parseAmount("125 000,50")).toEqual({ ok: true, value: "125000.50", amount: 125000.5 });
    expect(parseAmount("125 000")).toEqual({ ok: true, value: "125000", amount: 125000 });
  });
  it("names what is wrong", () => {
    expect(parseAmount("  ")).toEqual({ ok: false, problem: "empty" });
    expect(parseAmount("12abc")).toEqual({ ok: false, problem: "invalid" });
    expect(parseAmount("1.234")).toEqual({ ok: false, problem: "invalid" });
    expect(parseAmount("-5")).toEqual({ ok: false, problem: "invalid" });
    expect(parseAmount("0")).toEqual({ ok: false, problem: "not_positive" });
    expect(parseAmount("12345678901")).toEqual({ ok: false, problem: "invalid" });
  });
  it("checks the upper bound", () => {
    expect(parseAmount("200001", 200000)).toEqual({ ok: false, problem: "above_max" });
    expect(parseAmount("200000", 200000).ok).toBe(true);
  });
});

describe("refunds", () => {
  it("refunds paid payments only", () => {
    expect(isRefundable({ status: "paid" })).toBe(true);
    expect(isRefundable({ status: "refunded" })).toBe(false);
    expect(isRefundable({ status: "failed" })).toBe(false);
  });
  it("warns a manager above the limit, never an admin", () => {
    expect(refundOverLimit(MANAGER_REFUND_LIMIT_KZT, false)).toBe(false);
    expect(refundOverLimit(MANAGER_REFUND_LIMIT_KZT + 1, false)).toBe(true);
    expect(refundOverLimit(MANAGER_REFUND_LIMIT_KZT + 1, true)).toBe(false);
  });
  it("knows what is left to refund, without float noise", () => {
    expect(refundableRest({ amount_kzt: "100000.30", refunded_kzt: "0.10" })).toBe(100000.2);
    expect(refundableRest({ amount_kzt: "100", refunded_kzt: "150" })).toBe(0);
    expect(refundableRest({ amount_kzt: "100" })).toBe(100);
  });
  it("asks for refunds only where something was refunded", () => {
    expect(paymentsWithRefunds([{ id: 1, refunded_kzt: "0" }, { id: 2, refunded_kzt: "5000.00" }, { id: 3 }])).toEqual([2]);
  });
});

describe("labels", () => {
  it("shows a late scheduled installment as overdue", () => {
    expect(installmentLabel({ status: "scheduled", overdue: true }).en).toBe("Overdue");
    expect(installmentLabel({ status: "paid", overdue: true }).en).toBe("Paid");
  });
  it("recognises statuses and methods", () => {
    expect(isContractStatus("active")).toBe(true);
    expect(isContractStatus("archived")).toBe(false);
    expect(PAYMENT_METHODS.map((m) => m.id)).toEqual(["kaspi", "card", "cash"]);
    expect(isPaymentMethod("cheque")).toBe(false);
  });
});
