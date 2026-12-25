/** Pure money rules for the contract screens: paid share, what is left, amount input, refund checks. */
import { MANAGER_REFUND_LIMIT_KZT, type ContractDetail, type ContractRow, type PaymentRow } from "../../api/types";
import { toNumber } from "../../lib/format";

/** Whole percent of the contract already paid, 0..100 (a contract with a zero total counts as unpaid). */
export function paidShare(c: Pick<ContractRow, "paid_kzt" | "total_kzt">): number {
  const total = toNumber(c.total_kzt);
  if (total <= 0) return 0;
  const share = Math.round((toNumber(c.paid_kzt) / total) * 100);
  return Math.min(100, Math.max(0, share));
}

/** Whole tiyn (two decimals), so float noise never reaches a form or the API. */
export function cents(n: number): number {
  return Math.round(n * 100) / 100;
}

/** What the client still owes; never negative. */
export function outstanding(c: Pick<ContractRow, "paid_kzt" | "total_kzt">): number {
  return Math.max(0, cents(toNumber(c.total_kzt) - toNumber(c.paid_kzt)));
}

/** What may still come back from a payment: its amount less what was already refunded. */
export function refundableRest(p: Pick<PaymentRow, "amount_kzt" | "refunded_kzt">): number {
  return Math.max(0, cents(toNumber(p.amount_kzt) - toNumber(p.refunded_kzt)));
}

/** Amount to offer in the payment form: the next open installment, or the whole rest; never above the rest. */
export function suggestedPayment(c: Pick<ContractDetail, "paid_kzt" | "total_kzt" | "installments">): number {
  const rest = outstanding(c);
  const next = c.installments.find((i) => i.status === "scheduled" || i.status === "overdue");
  const amount = next ? toNumber(next.amount_kzt) : rest;
  return Math.min(amount, rest);
}

/** Whether a desk payment can be taken at all (the backend answers 409 otherwise). */
export function canTakePayment(c: Pick<ContractRow, "status" | "paid_kzt" | "total_kzt">): boolean {
  return c.status === "active" && outstanding(c) > 0;
}

export type AmountProblem = "empty" | "invalid" | "not_positive" | "above_max";
export type AmountCheck = { ok: true; value: string; amount: number } | { ok: false; problem: AmountProblem };

/** Up to 10 integer digits and 2 decimals: the backend Decimal(max_digits=12, decimal_places=2). */
const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

/**
 * Reads a tenge amount typed by a person: spaces (also no-break) are group separators and a comma
 * may be the decimal mark, so "125 000,50" is 125000.50. `value` is what goes to the API.
 */
export function parseAmount(raw: string, max?: number): AmountCheck {
  const text = raw.replace(/[\s  ]/g, "").replace(",", ".");
  if (!text) return { ok: false, problem: "empty" };
  if (!AMOUNT.test(text)) return { ok: false, problem: "invalid" };
  const amount = Number(text);
  if (!(amount > 0)) return { ok: false, problem: "not_positive" };
  if (max !== undefined && amount > max + 1e-9) return { ok: false, problem: "above_max" };
  return { ok: true, value: text, amount };
}

/** Only a paid payment can be refunded (409 otherwise). */
export function isRefundable(p: Pick<PaymentRow, "status">): boolean {
  return p.status === "paid";
}

/**
 * True when the amount is above what a manager may refund and the user has no `refunds.over_limit`:
 * the form warns before sending, the backend answers 403.
 */
export function refundOverLimit(amount: number, canOverLimit: boolean): boolean {
  return !canOverLimit && amount > MANAGER_REFUND_LIMIT_KZT;
}

/** Payments whose refunds are worth asking for: only those with something refunded, so no empty calls. */
export function paymentsWithRefunds(payments: readonly Pick<PaymentRow, "id" | "refunded_kzt">[]): number[] {
  return payments.filter((p) => toNumber(p.refunded_kzt) > 0).map((p) => p.id);
}
