/** Payment words for the money screens: status labels with a tone, and how a payment was taken. */
import type { PaymentRow, PaymentStatus } from "../../api/types";
import { tr, type Lang } from "../../lib/format";
import { rowOf } from "../../lib/labels";
import type { Tone } from "../../ui";

export type Label = { readonly ru: string; readonly en: string; readonly tone: Tone };

export const PAYMENT_STATUS: Readonly<Record<PaymentStatus, Label>> = {
  paid: { ru: "Оплачено", en: "Paid", tone: "ok" },
  pending: { ru: "В обработке", en: "Pending", tone: "neutral" },
  failed: { ru: "Отклонено", en: "Failed", tone: "danger" },
  refunded: { ru: "Возврат", en: "Refunded", tone: "warn" },
};

/** A value the SPA has no words for yet: shown as is, in a neutral tone. */
export function unknownLabel(value: string): Label {
  return { ru: value, en: value, tone: "neutral" };
}

/** Label of a payment status from the server; never throws on a status added later. */
export function paymentStatusOf(status: string): Label {
  return rowOf(PAYMENT_STATUS, status) ?? unknownLabel(status);
}

/** Filter order on the payments journal. */
export const PAYMENT_STATUSES: readonly PaymentStatus[] = ["paid", "pending", "failed", "refunded"];

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return typeof value === "string" && (PAYMENT_STATUSES as readonly string[]).includes(value);
}

/** "•••• 4242" for a card payment; the desk otherwise (cash, Kaspi and card taken at the office carry no card digits). */
export function paymentSource(p: Pick<PaymentRow, "card_last4">, lang: Lang): string {
  return p.card_last4 ? `•••• ${p.card_last4}` : tr(lang, "Касса", "Desk");
}
