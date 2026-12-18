export type Lang = "ru" | "en";

/** Pick the string for the current language. */
export function tr(lang: Lang, ru: string, en: string): string {
  return lang === "ru" ? ru : en;
}

const money = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

export function kzt(value: string | number | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : value ?? 0;
  return `${money.format(Number.isFinite(n) ? n : 0)} ₸`;
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("ru-RU");
}

export function dateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
}

export function monthLabel(ym: string, lang: Lang): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", { month: "short" });
}

const CONTRACT_STATUS: Record<string, [string, string, string]> = {
  draft: ["Черновик", "Draft", "muted"],
  active: ["Активен", "Active", "info"],
  completed: ["Оплачен", "Paid off", "ok"],
  cancelled: ["Расторгнут", "Cancelled", "danger"],
};
const PAYMENT_STATUS: Record<string, [string, string, string]> = {
  paid: ["Оплачено", "Paid", "ok"],
  pending: ["В обработке", "Pending", "muted"],
  failed: ["Отклонено", "Failed", "danger"],
  refunded: ["Возврат", "Refunded", "warn"],
};
const INSTALLMENT_STATUS: Record<string, [string, string, string]> = {
  scheduled: ["По графику", "Scheduled", "muted"],
  paid: ["Оплачен", "Paid", "ok"],
  overdue: ["Просрочен", "Overdue", "danger"],
  cancelled: ["Отменён", "Cancelled", "muted"],
};

export function statusOf(kind: "contract" | "payment" | "installment", status: string, lang: Lang): { label: string; tone: string } {
  const table = kind === "contract" ? CONTRACT_STATUS : kind === "payment" ? PAYMENT_STATUS : INSTALLMENT_STATUS;
  const row = table[status];
  return row ? { label: lang === "ru" ? row[0] : row[1], tone: row[2] } : { label: status, tone: "muted" };
}

/** ИИН — персональные данные: в списках показываем середину скрытой. */
export function maskIin(iin: string | null | undefined): string {
  const v = (iin || "").trim();
  if (v.length !== 12) return v || "—";
  return `${v.slice(0, 6)}••••${v.slice(10)}`;
}

/** Казахстанский номер в читаемом виде; всё необычное оставляем как есть. */
export function phone(value: string | null | undefined): string {
  const raw = (value || "").trim();
  const d = raw.replace(/\D/g, "");
  if (d.length === 11 && (d[0] === "7" || d[0] === "8")) {
    return `+7 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9, 11)}`;
  }
  return raw || "—";
}

/** Сколько дней прошло с даты; отрицательное — дата ещё впереди. */
export function daysSince(value: string | null | undefined): number | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((b - a) / 86400000);
}

/** «42 дня» с правильным окончанием. */
export function daysWord(n: number, lang: Lang): string {
  if (lang === "en") return `${n} ${n === 1 ? "day" : "days"}`;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} дня`;
  return `${n} дней`;
}
