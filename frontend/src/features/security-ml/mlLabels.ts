/** Labels, tones and error meanings of the Security / ML page; pure functions, tested in mlLabels.test.ts. */
import type { ApiError } from "../../api/client";
import type { MlBand, MlRole, ScoredRequest } from "../../api/types";
import type { Tone } from "../../ui";

/** A string in both languages; the page picks one with t(). */
export type Bilingual = { readonly ru: string; readonly en: string };

/** The req-v1 feature list (backend/app/ml/features.py), in plain words. Unknown names fall back to the raw name. */
const FEATURE_LABELS: Readonly<Record<string, Bilingual>> = {
  method_write: { ru: "Запись (POST, PUT, PATCH, DELETE)", en: "Write method (POST, PUT, PATCH, DELETE)" },
  status_4xx: { ru: "Ошибка клиента 4xx, кроме 401/403", en: "Client error 4xx, except 401/403" },
  status_auth_denied: { ru: "Отказ в доступе 401/403", en: "Access denied 401/403" },
  status_5xx: { ru: "Ошибка сервера 5xx", en: "Server error 5xx" },
  log_latency_ms: { ru: "Задержка, ln(1 + мс)", en: "Latency, ln(1 + ms)" },
  log_response_kb: { ru: "Размер ответа, ln(1 + КБ)", en: "Response size, ln(1 + KB)" },
  role_anonymous: { ru: "Без сессии", en: "No session" },
  role_admin: { ru: "Роль администратора", en: "Admin role" },
  off_hours: { ru: "Вне 08:00–19:59 по Алматы", en: "Outside 08:00–19:59 Almaty time" },
  route_sensitive: { ru: "Чувствительный маршрут", en: "Sensitive route" },
  route_unmatched: { ru: "Маршрут не найден", en: "No route matched" },
};

/** Short names for the top-features bars. */
const FEATURE_SHORT: Readonly<Record<string, Bilingual>> = {
  method_write: { ru: "запись", en: "write" },
  status_4xx: { ru: "4xx", en: "4xx" },
  status_auth_denied: { ru: "401/403", en: "401/403" },
  status_5xx: { ru: "5xx", en: "5xx" },
  log_latency_ms: { ru: "задержка", en: "latency" },
  log_response_kb: { ru: "размер", en: "size" },
  role_anonymous: { ru: "аноним", en: "anonymous" },
  role_admin: { ru: "админ", en: "admin" },
  off_hours: { ru: "нерабочее время", en: "off hours" },
  route_sensitive: { ru: "чувств. маршрут", en: "sensitive route" },
  route_unmatched: { ru: "нет маршрута", en: "unmatched" },
};

export function featureLabel(name: string): Bilingual {
  return FEATURE_LABELS[name] ?? { ru: name, en: name };
}

export function featureShort(name: string): Bilingual {
  return FEATURE_SHORT[name] ?? { ru: name, en: name };
}

const BANDS: Readonly<Record<MlBand, Bilingual & { tone: Tone }>> = {
  low: { ru: "Низкий", en: "Low", tone: "ok" },
  medium: { ru: "Средний", en: "Medium", tone: "warn" },
  high: { ru: "Высокий", en: "High", tone: "danger" },
};

export function bandLabel(band: MlBand): Bilingual & { tone: Tone } {
  return BANDS[band] ?? { ru: band, en: band, tone: "neutral" };
}

const ROLES: Readonly<Record<MlRole, Bilingual>> = {
  admin: { ru: "администратор", en: "admin" },
  manager: { ru: "менеджер", en: "manager" },
  viewer: { ru: "наблюдатель", en: "viewer" },
  authenticated: { ru: "сессия, роль неизвестна", en: "signed in, role unknown" },
  anonymous: { ru: "без сессии", en: "anonymous" },
};

export function roleLabel(role: MlRole): Bilingual {
  return ROLES[role] ?? { ru: role, en: role };
}

/** Most anomalous first, ties newest first (the backend's order; kept stable if it ever changes). */
export function byAnomaly(items: readonly ScoredRequest[]): ScoredRequest[] {
  return [...items].sort((a, b) => b.score - a.score || Date.parse(b.at) - Date.parse(a.at));
}

/** 0.8734 -> "0.873" */
export function scoreText(score: number): string {
  return Number.isFinite(score) ? score.toFixed(3) : "—";
}

/** 0.62 -> 62 (whole percent, clamped to 0..100). */
export function percent(share: number): number {
  if (!Number.isFinite(share)) return 0;
  return Math.round(Math.min(1, Math.max(0, share)) * 100);
}

export function msText(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  return `${ms < 10 ? ms.toFixed(1) : Math.round(ms).toLocaleString("en-US").replace(/,/g, " ")} ms`;
}

export function bytesText(bytes: number): string {
  if (!Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** "06 UTC · 11 Алматы": the model reads UTC, people read Almaty time (UTC+5). */
export function hourText(hour: number, lang: "ru" | "en"): string {
  const almaty = (hour + 5) % 24;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hour)} UTC · ${pad(almaty)} ${lang === "ru" ? "Алматы" : "Almaty"}`;
}

/** Time of a buffered request with seconds, in the UI locale. */
export function timeText(iso: string, lang: "ru" | "en"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(lang === "ru" ? "ru-RU" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// ------------------------------------------------------------------------------------------------- failures

export type MlFailureKind =
  | "model_unavailable"
  | "overloaded"
  | "schema_mismatch"
  | "input_invalid"
  | "timeout"
  | "forbidden"
  | "unauthorized"
  | "network"
  | "other";

export type MlFailureInfo = {
  kind: MlFailureKind;
  title: Bilingual;
  meaning: Bilingual;
  /** The ECS event.action the backend wrote for this request, when there is one. */
  action: string | null;
  /** A retry can help (the cause may pass on its own). */
  retryable: boolean;
};

const FAILURES: Readonly<Record<MlFailureKind, Omit<MlFailureInfo, "kind">>> = {
  model_unavailable: {
    title: { ru: "Модель недоступна", en: "Model unavailable" },
    meaning: {
      ru: "Файл модели отсутствует, не читается или не является описанием модели. Оценка невозможна, пока файл не исправят; остальная CRM работает как обычно.",
      en: "The model file is missing, unreadable or not a model description. Scoring stops until the file is fixed; the rest of the CRM keeps working.",
    },
    action: "ml.model_unavailable",
    retryable: true,
  },
  overloaded: {
    title: { ru: "Модель занята", en: "Model busy" },
    meaning: {
      ru: "Все слоты инференса заняты (предел max_concurrency). Запрос не выполнялся; повторите позже.",
      en: "Every inference slot is taken (the max_concurrency limit). The request did not run; try again later.",
    },
    action: "ml.overloaded",
    retryable: true,
  },
  schema_mismatch: {
    title: { ru: "Модель не совпадает со схемой признаков", en: "Model does not match the feature schema" },
    meaning: {
      ru: "Модель построена для другого списка признаков или другой feature_version, чем выдаёт код. Это ошибка развёртывания, а не ввода: повтор не поможет.",
      en: "The model was built for another feature list or feature_version than the code produces. This is a deployment fault, not an input error: a retry will not help.",
    },
    action: "ml.schema_mismatch",
    retryable: false,
  },
  input_invalid: {
    title: { ru: "Недопустимые признаки", en: "Invalid request features" },
    meaning: {
      ru: "Вектор не прошёл проверку контракта: значение вне диапазона, не конечное число, неизвестное или лишнее поле. Поля и причины ниже.",
      en: "The vector failed the contract check: a value out of range, not a finite number, or an unknown or extra field. Fields and reasons below.",
    },
    action: "ml.input_invalid",
    retryable: false,
  },
  timeout: {
    title: { ru: "Превышено время инференса", en: "Inference timed out" },
    meaning: {
      ru: "Вычисление не уложилось в timeout_ms. Слот остаётся занят, пока вычисление не закончится, поэтому следующий запрос может получить 503 «занято».",
      en: "Inference did not finish within timeout_ms. Its slot stays taken until the computation ends, so the next request may get 503 busy.",
    },
    action: "ml.timeout",
    retryable: true,
  },
  forbidden: {
    title: { ru: "Нет доступа", en: "Not allowed" },
    meaning: { ru: "Оценка запросов доступна только администратору.", en: "Scoring is available to admins only." },
    action: null,
    retryable: false,
  },
  unauthorized: {
    title: { ru: "Сессия закончилась", en: "Session ended" },
    meaning: { ru: "Войдите снова.", en: "Sign in again." },
    action: null,
    retryable: false,
  },
  network: {
    title: { ru: "Сервер не ответил", en: "The server did not answer" },
    meaning: {
      ru: "Ответа нет: сеть, прокси или сервер остановлен. Запрос мог не дойти до модели.",
      en: "No answer: network, proxy or a stopped server. The request may not have reached the model.",
    },
    action: null,
    retryable: true,
  },
  other: {
    title: { ru: "Ошибка оценки", en: "Scoring failed" },
    meaning: {
      ru: "Неожиданный ответ сервера. Код и ID запроса помогут найти строку в журнале.",
      en: "An unexpected server answer. The status and request id find the line in the log.",
    },
    action: null,
    retryable: true,
  },
};

/** Which ML failure an ApiError is. The two 503s differ only by their detail text (ml/errors.py public_message). */
export function classifyMlError(err: Pick<ApiError, "status" | "detail">): MlFailureInfo {
  const kind = failureKind(err);
  return { kind, ...FAILURES[kind] };
}

function failureKind({ status, detail }: Pick<ApiError, "status" | "detail">): MlFailureKind {
  switch (status) {
    case 0:
      return "network";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 422:
      return "input_invalid";
    case 500:
      return /schema/i.test(detail) ? "schema_mismatch" : "other";
    case 503:
      return /busy/i.test(detail) ? "overloaded" : "model_unavailable";
    case 504:
      return "timeout";
    default:
      return "other";
  }
}

/** `load_error` of /api/ml/status is "<kind>: <message>"; kind is null when the prefix is not a known failure. */
export function parseLoadError(loadError: string): { kind: MlFailureKind | null; message: string } {
  const m = /^([a-z_]+):\s*([\s\S]*)$/.exec(loadError);
  if (m && m[1] && m[1] in FAILURES) return { kind: m[1] as MlFailureKind, message: m[2] ?? "" };
  return { kind: null, message: loadError };
}

export function failureInfo(kind: MlFailureKind): MlFailureInfo {
  return { kind, ...FAILURES[kind] };
}

/** "hour: Input should be less than or equal to 23"; "<body>" when the error is about the whole body. */
export function issueField(loc: readonly (string | number)[]): string {
  const parts = loc.filter((p) => p !== "body");
  return parts.length ? parts.join(".") : "<body>";
}
