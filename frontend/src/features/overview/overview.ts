/** Pure helpers for the overview: month-over-month change, compact axis money, chart summary, funnel rows. */
import type { Dashboard, LeadFunnel, LeadStage } from "../../api/types";
import { kzt, monthLabel, parseDate, toNumber, tr, type Lang } from "../../lib/format";
import type { LinePoint } from "../../ui/lineGeometry";

/** Whole-percent change of this month against the previous one; null when last month had no revenue. */
export function revenueDelta(month: string | number, prev: string | number): number | null {
  const m = toNumber(month);
  const p = toNumber(prev);
  if (p <= 0) return null;
  return Math.round(((m - p) / p) * 100);
}

/** "+12 % к прошлому месяцу" with a true minus sign; a plain phrase when there is nothing to compare. */
export function deltaText(delta: number | null, lang: Lang): string {
  if (delta === null) return tr(lang, "В прошлом месяце оплат не было", "No revenue last month");
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return `${sign}${Math.abs(delta)} % ${tr(lang, "к прошлому месяцу", "vs last month")}`;
}

export function deltaTone(delta: number | null): "ok" | "danger" | "neutral" {
  if (delta === null || delta === 0) return "neutral";
  return delta > 0 ? "ok" : "danger";
}

/** Short tenge for axis ticks: "0", "250 тыс.", "1,5 млн" / "250K", "1.5M". */
export function compactKzt(value: number, lang: Lang): string {
  if (value === 0) return "0";
  return new Intl.NumberFormat(lang === "ru" ? "ru-RU" : "en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

/** "декабрь 2026" for a "YYYY-MM" key. */
export function periodLabel(ym: string | undefined, lang: Lang): string {
  if (!ym) return "—";
  const d = parseDate(`${ym}-01`);
  if (!d) return ym;
  return d.toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", { month: "long", year: "numeric" });
}

export function revenuePoints(rows: Dashboard["revenue_by_month"], lang: Lang): LinePoint[] {
  return rows.map((r) => ({ key: r.month, label: monthLabel(r.month, lang), value: toNumber(r.amount_kzt) }));
}

/** One sentence for screen readers: the range of months, the best month and the latest figure. */
export function revenueSummary(points: readonly LinePoint[], lang: Lang): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return tr(lang, "Выручки за период нет", "No revenue in the period");
  const best = points.reduce((a, b) => (b.value > a.value ? b : a), first);
  return tr(
    lang,
    `Выручка по месяцам, ${first.label} – ${last.label}: максимум ${kzt(best.value)} (${best.label}), последний месяц ${kzt(last.value)}`,
    `Revenue by month, ${first.label} – ${last.label}: highest ${kzt(best.value)} (${best.label}), latest month ${kzt(last.value)}`,
  );
}

export const LEAD_STAGE_LABEL: Readonly<Record<LeadStage, { ru: string; en: string }>> = {
  new: { ru: "Новые", en: "New" },
  contacted: { ru: "Связались", en: "Contacted" },
  trial: { ru: "Пробное занятие", en: "Trial lesson" },
  offer: { ru: "Предложение", en: "Offer" },
  won: { ru: "Стали клиентами", en: "Won" },
  lost: { ru: "Отказ", en: "Lost" },
};

/** Stages in pipeline order; "lost" is reported apart, not as a step of the funnel. */
const FUNNEL_ORDER: readonly LeadStage[] = ["new", "contacted", "trial", "offer", "won"];

export type FunnelRow = { stage: LeadStage; count: number; /** 0..1 of the largest stage, for the bar */ ratio: number };

export function funnelRows(f: Pick<LeadFunnel, "stages">): FunnelRow[] {
  const counts = FUNNEL_ORDER.map((stage) => ({ stage, count: f.stages[stage] ?? 0 }));
  const max = Math.max(0, ...counts.map((c) => c.count));
  return counts.map((c) => ({ ...c, ratio: max > 0 ? c.count / max : 0 }));
}

export function funnelTotal(f: Pick<LeadFunnel, "stages">): number {
  return Object.values(f.stages).reduce((sum, n) => sum + (n ?? 0), 0);
}
