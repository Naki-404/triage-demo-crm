/** Label tables and small pure helpers of the clients module. */
import type { ApiError } from "../../api/client";
import type { Client, ClientUpdate, ContractStatus, Enrollment, TaskPriority, TaskStatus } from "../../api/types";
import { toNumber, tr, type Lang } from "../../lib/format";
import { rowOf } from "../../lib/labels";
import type { Tone } from "../../ui";

type Label = { readonly ru: string; readonly en: string };
type ToneLabel = Label & { readonly tone: Tone };

export const CONTRACT_STATUS: Readonly<Record<ContractStatus, ToneLabel>> = {
  draft: { ru: "Черновик", en: "Draft", tone: "neutral" },
  active: { ru: "Активен", en: "Active", tone: "info" },
  completed: { ru: "Оплачен", en: "Paid off", tone: "ok" },
  cancelled: { ru: "Расторгнут", en: "Cancelled", tone: "danger" },
};

export const DOCUMENT_KIND: Readonly<Record<string, Label>> = {
  passport: { ru: "Удостоверение личности", en: "ID document" },
  contract: { ru: "Договор", en: "Contract" },
  receipt: { ru: "Квитанция", en: "Receipt" },
  other: { ru: "Другое", en: "Other" },
};

export const TASK_PRIORITY: Readonly<Record<TaskPriority, ToneLabel>> = {
  low: { ru: "Низкий", en: "Low", tone: "neutral" },
  normal: { ru: "Обычный", en: "Normal", tone: "info" },
  high: { ru: "Высокий", en: "High", tone: "warn" },
};

export const TASK_STATUS: Readonly<Record<TaskStatus, ToneLabel>> = {
  open: { ru: "Открыта", en: "Open", tone: "info" },
  done: { ru: "Выполнена", en: "Done", tone: "ok" },
};

/** Anything the server sends that is not in a table is shown as is, in a neutral tone. */
export function labelOf(table: Readonly<Record<string, Label>>, key: string, lang: Lang): string {
  const row = rowOf(table, key);
  return row ? tr(lang, row.ru, row.en) : key;
}

export function toneOf<K extends string>(table: Readonly<Record<K, ToneLabel>>, key: string): Tone {
  return (table as Readonly<Record<string, ToneLabel | undefined>>)[key]?.tone ?? "neutral";
}

/** 0 = one payment; otherwise the months accepted by POST /contracts/{id}/installments. */
export type PaymentPlan = 0 | 3 | 6 | 12;
export const PAYMENT_PLANS: readonly PaymentPlan[] = [0, 3, 6, 12];

export function isPaymentPlan(value: number): value is PaymentPlan {
  return (PAYMENT_PLANS as readonly number[]).includes(value);
}

export function paymentPlanLabel(plan: PaymentPlan, lang: Lang): string {
  return plan === 0 ? tr(lang, "Одним платежом", "One payment") : tr(lang, `Рассрочка на ${plan} мес.`, `${plan} monthly installments`);
}

/** «12 КБ» / «1,4 МБ». */
export function fileSize(bytes: number, lang: Lang): string {
  const fmt = (n: number) => n.toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${fmt(bytes)} ${tr(lang, "Б", "B")}`;
  if (bytes < 1024 * 1024) return `${fmt(bytes / 1024)} ${tr(lang, "КБ", "KB")}`;
  return `${fmt(bytes / (1024 * 1024))} ${tr(lang, "МБ", "MB")}`;
}

/** Proposed contract number, the legacy format: BA-<year>-<client id>-<last 5 digits of the clock>. */
export function suggestContractNumber(clientId: number, now: Date = new Date()): string {
  return `BA-${now.getFullYear()}-${clientId}-${String(now.getTime()).slice(-5)}`;
}

/** Sum of the picked enrollments' prices, in tenge. */
export function pickedTotal(enrollments: readonly Enrollment[], picked: ReadonlySet<number>): number {
  return enrollments.filter((e) => picked.has(e.id)).reduce((sum, e) => sum + toNumber(e.price_kzt), 0);
}

/** Enrollments that are not on a contract yet. */
export function unbilled(enrollments: readonly Enrollment[]): Enrollment[] {
  return enrollments.filter((e) => e.contract_id === null);
}

export type ClientDraft = { name: string; phone: string; email: string; birth_date: string };

export function draftOf(client: Client): ClientDraft {
  return { name: client.name, phone: client.phone ?? "", email: client.email ?? "", birth_date: client.birth_date ?? "" };
}

/**
 * PATCH body with only the fields that changed; an emptied optional field becomes null.
 * The IIN is never part of it (ClientUpdate has no iin).
 */
export function clientPatch(client: Client, draft: ClientDraft): ClientUpdate {
  const out: ClientUpdate = {};
  const name = draft.name.trim();
  if (name !== client.name) out.name = name;
  const optional = (value: string): string | null => (value.trim() === "" ? null : value.trim());
  if (optional(draft.phone) !== (client.phone ?? null)) out.phone = optional(draft.phone);
  if (optional(draft.email) !== (client.email ?? null)) out.email = optional(draft.email);
  if (optional(draft.birth_date) !== (client.birth_date ?? null)) out.birth_date = optional(draft.birth_date);
  return out;
}

/** The message of a 422 issue for one body field (`loc` like ["body", "email"]), if the server sent one. */
export function issueFor(error: ApiError | null, field: string): string | undefined {
  return error?.issues.find((issue) => issue.loc[issue.loc.length - 1] === field)?.msg;
}

