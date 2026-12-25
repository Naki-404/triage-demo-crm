/** Contract and installment words, and the desk payment methods. */
import type { ContractStatus, InstallmentRow, InstallmentStatus, PaymentMethod } from "../../api/types";
import { rowOf } from "../../lib/labels";
import { unknownLabel, type Label } from "../payments/labels";

export const CONTRACT_STATUS: Readonly<Record<ContractStatus, Label>> = {
  draft: { ru: "Черновик", en: "Draft", tone: "neutral" },
  active: { ru: "Активен", en: "Active", tone: "info" },
  completed: { ru: "Оплачен", en: "Paid off", tone: "ok" },
  cancelled: { ru: "Расторгнут", en: "Cancelled", tone: "danger" },
};

/** Label of a contract status from the server; never throws on a status added later. */
export function contractStatusOf(status: string): Label {
  return rowOf(CONTRACT_STATUS, status) ?? unknownLabel(status);
}

/** Filter order on the contracts list. */
export const CONTRACT_STATUSES: readonly ContractStatus[] = ["active", "draft", "completed", "cancelled"];

export function isContractStatus(value: unknown): value is ContractStatus {
  return typeof value === "string" && (CONTRACT_STATUSES as readonly string[]).includes(value);
}

export const INSTALLMENT_STATUS: Readonly<Record<InstallmentStatus, Label>> = {
  scheduled: { ru: "По графику", en: "Scheduled", tone: "neutral" },
  paid: { ru: "Оплачен", en: "Paid", tone: "ok" },
  overdue: { ru: "Просрочен", en: "Overdue", tone: "danger" },
  cancelled: { ru: "Отменён", en: "Cancelled", tone: "neutral" },
};

/** A scheduled installment past its due date reads as overdue even before the nightly job marks it. */
export function installmentLabel(i: Pick<InstallmentRow, "status" | "overdue">): Label {
  if (i.status === "scheduled" && i.overdue) return INSTALLMENT_STATUS.overdue;
  return rowOf(INSTALLMENT_STATUS, i.status) ?? unknownLabel(i.status);
}

/** Desk payment methods, in the order the cashier meets them (POST /contracts/{id}/payments). */
export const PAYMENT_METHODS: readonly { id: PaymentMethod; ru: string; en: string }[] = [
  { id: "kaspi", ru: "Kaspi", en: "Kaspi" },
  { id: "card", ru: "Карта в офисе", en: "Card at the desk" },
  { id: "cash", ru: "Наличные", en: "Cash" },
];

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return PAYMENT_METHODS.some((m) => m.id === value);
}
