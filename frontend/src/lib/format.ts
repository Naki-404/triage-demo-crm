/** Formatting for the whole SPA: language pick, tenge, numbers, dates, phones, IIN. */

export type Lang = "ru" | "en";

export const LANGS: readonly Lang[] = ["ru", "en"];

export function isLang(value: unknown): value is Lang {
  return value === "ru" || value === "en";
}

/** Pick the string for the current language. */
export function tr(lang: Lang, ru: string, en: string): string {
  return lang === "ru" ? ru : en;
}

function locale(lang: Lang): string {
  return lang === "ru" ? "ru-RU" : "en-GB";
}

const integer = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

/** Backend money is a Decimal serialised as a string; anything unparsable counts as 0. */
export function toNumber(value: string | number | null | undefined): number {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** «1 250 000 ₸»: whole tenge, grouped with no-break spaces. */
export function kzt(value: string | number | null | undefined): string {
  return `${integer.format(toNumber(value))} ₸`;
}

/** A plain grouped integer, the same grouping as kzt(). */
export function num(value: string | number | null | undefined): string {
  return integer.format(toNumber(value));
}

/** «12,5 %» / «12.5 %»; null or NaN gives a dash. */
export function pct(value: number | null | undefined, lang: Lang = "ru", digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString(locale(lang), { maximumFractionDigits: digits })} %`;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const NAIVE_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * Parses API dates. A bare YYYY-MM-DD is a local calendar date, not UTC midnight.
 * The backend stores UTC and sends it without a zone ("2026-12-20T10:57:00"), so a date-time without one is read as UTC.
 */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = DATE_ONLY.exec(value);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(NAIVE_DATE_TIME.test(value) ? `${value.replace(" ", "T")}Z` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function shortDate(value: string | null | undefined, lang: Lang = "ru"): string {
  if (!value) return "—";
  const d = parseDate(value);
  return d ? d.toLocaleDateString(locale(lang)) : value;
}

export function dateTime(value: string | null | undefined, lang: Lang = "ru"): string {
  if (!value) return "—";
  const d = parseDate(value);
  return d ? d.toLocaleString(locale(lang), { dateStyle: "short", timeStyle: "short" }) : value;
}

/** Hours and minutes only, for something that happens within the hour. */
export function timeOnly(value: string | null | undefined, lang: Lang = "ru"): string {
  const d = parseDate(value);
  return d ? d.toLocaleTimeString(locale(lang), { timeStyle: "short" }) : "—";
}

/** Short month name for a "YYYY-MM" key. */
export function monthLabel(ym: string, lang: Lang): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString(locale(lang), { month: "short" });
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
export function daysSince(value: string | null | undefined, today: Date = new Date()): number | null {
  const d = parseDate(value);
  if (!d) return null;
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((b - a) / 86400000);
}

/** «просрочен 42 дня»; plain «просрочен» on the due day itself. */
export function overdueText(due: string | null | undefined, lang: Lang, today: Date = new Date()): string {
  const word = tr(lang, "просрочен", "overdue");
  const days = daysSince(due, today);
  return days !== null && days > 0 ? `${word} ${daysWord(days, lang)}` : word;
}

/** «42 дня» с правильным окончанием. */
export function daysWord(n: number, lang: Lang): string {
  if (lang === "en") return `${n} ${Math.abs(n) === 1 ? "day" : "days"}`;
  const abs = Math.abs(n);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} дня`;
  return `${n} дней`;
}
