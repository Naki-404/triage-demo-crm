/**
 * The one place the SPA talks HTTP.
 *
 * - Every failure becomes an ApiError {status, detail, requestId}; requestId comes from the
 *   X-Request-ID response header so the UI can show it next to the error (CSIP correlates by it).
 * - JSON bodies get a JSON Content-Type; FormData bodies get none, so the browser sets the boundary.
 * - A 401 calls the registered session-reset handler (expired session -> login screen).
 * - Response headers other than X-Request-ID are ignored; in particular X-Redirect-To is never followed.
 */

export type QueryValue = string | number | boolean | null | undefined;
export type Query = Readonly<Record<string, QueryValue>>;

/** One entry of a FastAPI 422 body. */
export type ValidationIssue = {
  readonly loc: readonly (string | number)[];
  readonly msg: string;
  readonly type?: string;
};

export class ApiError extends Error {
  /** HTTP status; 0 when the request never got a response (network down, CORS, DNS). */
  readonly status: number;
  /** Human-readable reason, taken from the `detail` of the body when there is one. */
  readonly detail: string;
  /** X-Request-ID of the failed response, or null when the server did not send one. */
  readonly requestId: string | null;
  /** Field errors of a 422 response; empty otherwise. */
  readonly issues: readonly ValidationIssue[];

  constructor(status: number, detail: string, requestId: string | null = null, issues: readonly ValidationIssue[] = []) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.requestId = requestId;
    this.issues = issues;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

/** True for the error fetch throws when its AbortSignal fires; callers ignore those. */
export function isAbort(value: unknown): boolean {
  return value instanceof DOMException && value.name === "AbortError";
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

/** Registers the session reset called on any 401; returns a function that unregisters it. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

/** "?a=1&b=x" from the defined, non-empty values; false is dropped, true is sent as "true". */
export function qs(params: Query = {}): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

/** URL for a file the browser downloads itself (an <a href download>); only same-origin /api paths. */
export function downloadUrl(path: string, query?: Query): string {
  if (!path.startsWith("/api/")) throw new Error(`downloadUrl expects an /api/ path, got ${path}`);
  return `${path}${qs(query)}`;
}

function isIssue(value: unknown): value is ValidationIssue {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { loc?: unknown; msg?: unknown };
  return Array.isArray(v.loc) && typeof v.msg === "string";
}

function issueText(issue: ValidationIssue): string {
  const field = issue.loc.filter((p) => p !== "body" && p !== "query" && p !== "path").join(".");
  return field ? `${field}: ${issue.msg}` : issue.msg;
}

/**
 * Turns an error body into {detail, issues}. Shapes handled:
 * - `{detail: "text"}` (FastAPI HTTPException);
 * - `{detail: [{loc, msg, type}]}` (FastAPI request validation, 422);
 * - `{detail: {message, errors: [{loc, msg, type}]}}` (routers that wrap their own 422, e.g. /api/ml/score);
 * - anything else: the JSON of `detail`, the raw text, or the fallback.
 */
export function parseErrorBody(body: unknown, fallback: string): { detail: string; issues: ValidationIssue[] } {
  const raw = typeof body === "object" && body !== null && "detail" in body ? (body as { detail: unknown }).detail : body;
  if (typeof raw === "string" && raw.trim()) return { detail: raw, issues: [] };
  if (Array.isArray(raw)) {
    const issues = raw.filter(isIssue);
    if (issues.length) return { detail: issues.map(issueText).join("; "), issues };
  }
  if (raw !== null && raw !== undefined && typeof raw === "object" && !Array.isArray(raw)) {
    const { message, errors } = raw as { message?: unknown; errors?: unknown };
    const issues = Array.isArray(errors) ? errors.filter(isIssue) : [];
    const text = typeof message === "string" && message.trim() ? message : null;
    if (text || issues.length) return { detail: text ?? issues.map(issueText).join("; "), issues };
    return { detail: JSON.stringify(raw), issues: [] };
  }
  return { detail: fallback, issues: [] };
}

async function readBody(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined;
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (!text) return undefined;
  if (type.includes("json")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

export type CallOptions = {
  readonly signal?: AbortSignal;
  /** Set false where a 401 is an expected answer (login, the boot-time /me check). */
  readonly resetOn401?: boolean;
};

async function send(path: string, init: RequestInit, opts: CallOptions = {}): Promise<unknown> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (typeof init.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (init.body instanceof FormData) headers.delete("Content-Type");

  let res: Response;
  try {
    res = await fetch(path, { credentials: "include", ...init, headers, signal: opts.signal ?? init.signal });
  } catch (err) {
    if (isAbort(err)) throw err;
    throw new ApiError(0, "Network error: the server did not answer");
  }

  const requestId = res.headers.get("X-Request-ID");
  if (!res.ok) {
    let body: unknown;
    try {
      body = await readBody(res);
    } catch {
      body = undefined;
    }
    const { detail, issues } = parseErrorBody(body, res.statusText || `HTTP ${res.status}`);
    if (res.status === 401 && opts.resetOn401 !== false) unauthorizedHandler?.();
    throw new ApiError(res.status, detail, requestId, issues);
  }
  return readBody(res);
}

/**
 * Low-level call with a raw RequestInit; the verb helpers below build on it.
 * The cast to T is the single trust boundary: the shapes are declared in types.ts from the backend schemas.
 */
export async function request<T>(path: string, init: RequestInit = {}, opts?: CallOptions): Promise<T> {
  return (await send(path, init, opts)) as T;
}

export function get<T>(path: string, query?: Query, opts?: CallOptions): Promise<T> {
  return request<T>(`${path}${qs(query)}`, { method: "GET" }, opts);
}

export function post<T>(path: string, body?: unknown, opts?: CallOptions): Promise<T> {
  return request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }, opts);
}

export function patch<T>(path: string, body: unknown, opts?: CallOptions): Promise<T> {
  return request<T>(path, { method: "PATCH", body: JSON.stringify(body) }, opts);
}

export function put<T>(path: string, body: unknown, opts?: CallOptions): Promise<T> {
  return request<T>(path, { method: "PUT", body: JSON.stringify(body) }, opts);
}

export function del<T = void>(path: string, opts?: CallOptions): Promise<T> {
  return request<T>(path, { method: "DELETE" }, opts);
}

/** Multipart upload: no Content-Type header, the browser writes the boundary. */
export function postForm<T>(path: string, form: FormData, opts?: CallOptions): Promise<T> {
  return request<T>(path, { method: "POST", body: form }, opts);
}
