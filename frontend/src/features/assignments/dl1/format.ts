/**
 * Number formatting for the DL-1 page. Decimals use a point in both languages (as in the notebooks and the report),
 * integers are grouped like the rest of the SPA; anything missing or not finite is a dash.
 */
import { num, tr, type Lang } from "../../../lib/format";

export const DASH = "—";

function finite(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** A metric such as PR-AUC with a fixed number of decimals (4 for test tables, 6 for validation scores). */
export function fixed(v: number | null | undefined, digits = 4): string {
  return finite(v) ? v.toFixed(digits) : DASH;
}

/** A difference with an explicit sign and a true minus: «+0.0123», «−0.0040». */
export function signed(v: number | null | undefined, digits = 4): string {
  if (!finite(v)) return DASH;
  const body = Math.abs(v).toFixed(digits);
  if (Number(body) === 0) return body;
  return `${v > 0 ? "+" : "−"}${body}`;
}

/** A whole count, grouped: «2 830 743». */
export function count(v: number | null | undefined): string {
  return finite(v) ? num(v) : DASH;
}

/** Seconds with one decimal. */
export function seconds(v: number | null | undefined): string {
  return finite(v) ? v.toFixed(1) : DASH;
}

/** Inference time per 10 000 flows, given in seconds, shown in milliseconds. */
export function msPer10k(secondsPer10k: number | null | undefined): string {
  if (!finite(secondsPer10k)) return DASH;
  const ms = secondsPer10k * 1000;
  return ms < 1 ? ms.toFixed(3) : ms.toFixed(2);
}

/** A percentage with a point decimal: «80.30 %». */
export function percent(v: number | null | undefined, digits = 2): string {
  return finite(v) ? `${v.toFixed(digits)} %` : DASH;
}

/** One cell of a tuning grid or a parameter list, whatever the notebook wrote there. */
export function cellValue(key: string, v: unknown, lang: Lang): string {
  if (v === null || v === undefined) return DASH;
  if (typeof v === "boolean") return v ? tr(lang, "да", "yes") : tr(lang, "нет", "no");
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((x) => cellValue(key, x, lang)).join(", ");
  if (typeof v !== "number") return JSON.stringify(v);
  if (!Number.isFinite(v)) return DASH;
  if (/pr_auc|roc_auc/i.test(key)) return fixed(v, 6);
  if (/(^|_)s$/.test(key)) return seconds(v);
  if (Number.isInteger(v) && Math.abs(v) >= 10_000) return count(v);
  return String(v);
}
