/**
 * The scoring playground form: a draft of strings, checked against the same bounds as
 * backend/app/ml/contract.py before anything is sent. Pure; tested in featureForm.test.ts.
 */
import { ML_BOUNDS } from "../../api/ml";
import type { HttpMethod, MlRole, RequestFeatures } from "../../api/types";
import type { Bilingual } from "./mlLabels";

export type FeatureField = keyof RequestFeatures;

export const FEATURE_FIELDS: readonly FeatureField[] = ["method", "route", "status", "latency_ms", "response_bytes", "role", "hour"];

/** What the inputs hold: numbers stay text until the check. */
export type FeatureDraft = {
  method: HttpMethod;
  route: string;
  status: string;
  latency_ms: string;
  response_bytes: string;
  role: MlRole;
  hour: string;
};

export type FieldErrors = Partial<Record<FeatureField, Bilingual>>;

export type CheckResult = { ok: true; value: RequestFeatures } | { ok: false; errors: FieldErrors };

/** Presets: a quiet list read and the backend test's suspicious request (anonymous password reset at night). */
export const PRESETS = {
  typical: {
    method: "GET",
    route: "/api/customers",
    status: "200",
    latency_ms: "25",
    response_bytes: "2048",
    role: "manager",
    hour: "6",
  },
  suspicious: {
    method: "POST",
    route: "/api/users/{user_id}/reset-password",
    status: "403",
    latency_ms: "40",
    response_bytes: "30",
    role: "anonymous",
    hour: "22",
  },
} as const satisfies Record<string, FeatureDraft>;

/** Route templates offered in the datalist (typing any other template is fine). */
export const ROUTE_SUGGESTIONS: readonly string[] = [
  "/api/customers",
  "/api/customers/{client_id}",
  "/api/contracts/{contract_id}",
  "/api/payments",
  "/api/leads",
  "/api/tasks",
  "/api/auth/login",
  "/api/auth/password",
  "/api/users",
  "/api/users/{user_id}/reset-password",
  "/api/audit/export",
  "/api/stand",
  ML_BOUNDS.unmatchedRoute,
];

type Range = { readonly min: number; readonly max: number };

const required: Bilingual = { ru: "Укажите значение", en: "Enter a value" };

function numberIn(raw: string, range: Range, integer: boolean): number | Bilingual {
  const text = raw.trim().replace(",", ".");
  if (!text) return required;
  // Number("") is 0 and Number(" 1 ") is 1; the trim above and this pattern keep only plain decimals.
  if (!/^-?\d+(\.\d+)?$/.test(text)) return { ru: "Введите число", en: "Enter a number" };
  const n = Number(text);
  if (!Number.isFinite(n)) return { ru: "Введите конечное число", en: "Enter a finite number" };
  if (integer && !Number.isInteger(n)) return { ru: "Введите целое число", en: "Enter a whole number" };
  if (n < range.min || n > range.max) {
    const lo = range.min.toLocaleString("ru-RU");
    const hi = range.max.toLocaleString("ru-RU");
    return { ru: `От ${lo} до ${hi}`, en: `From ${lo} to ${hi}` };
  }
  return n;
}

function routeError(route: string): Bilingual | null {
  if (!route) return required;
  if (route.length > ML_BOUNDS.routeMaxLength) {
    return { ru: `Не длиннее ${ML_BOUNDS.routeMaxLength} символов`, en: `At most ${ML_BOUNDS.routeMaxLength} characters` };
  }
  if (!ML_BOUNDS.routePattern.test(route)) {
    return {
      ru: "Шаблон маршрута: начинается с /, без ?, % и пробелов, параметры в {скобках}; или <unmatched>",
      en: "A route template: starts with /, no ?, % or spaces, parameters in {braces}; or <unmatched>",
    };
  }
  return null;
}

/** Checks the draft against the contract bounds; returns the vector to send or an error per field. */
export function checkDraft(draft: FeatureDraft): CheckResult {
  const errors: FieldErrors = {};

  if (!(ML_BOUNDS.methods as readonly string[]).includes(draft.method)) errors.method = { ru: "Неизвестный метод", en: "Unknown method" };
  if (!(ML_BOUNDS.roles as readonly string[]).includes(draft.role)) errors.role = { ru: "Неизвестная роль", en: "Unknown role" };

  const route = draft.route.trim();
  const rErr = routeError(route);
  if (rErr) errors.route = rErr;

  const status = numberIn(draft.status, ML_BOUNDS.status, true);
  const latency = numberIn(draft.latency_ms, ML_BOUNDS.latencyMs, false);
  const bytes = numberIn(draft.response_bytes, ML_BOUNDS.responseBytes, true);
  const hour = numberIn(draft.hour, ML_BOUNDS.hour, true);
  if (typeof status !== "number") errors.status = status;
  if (typeof latency !== "number") errors.latency_ms = latency;
  if (typeof bytes !== "number") errors.response_bytes = bytes;
  if (typeof hour !== "number") errors.hour = hour;

  if (
    Object.keys(errors).length > 0 ||
    typeof status !== "number" ||
    typeof latency !== "number" ||
    typeof bytes !== "number" ||
    typeof hour !== "number"
  ) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: { method: draft.method, route, status, latency_ms: latency, response_bytes: bytes, role: draft.role, hour },
  };
}

/** The first field with an error, in form order (focus goes there on submit). */
export function firstErrorField(errors: FieldErrors): FeatureField | null {
  return FEATURE_FIELDS.find((f) => errors[f] !== undefined) ?? null;
}

/** A server 422 `loc` mapped to a form field when it names one (["hour"] -> "hour"). */
export function fieldOfLoc(loc: readonly (string | number)[]): FeatureField | null {
  const head = loc.find((p) => p !== "body");
  return typeof head === "string" && (FEATURE_FIELDS as readonly string[]).includes(head) ? (head as FeatureField) : null;
}
