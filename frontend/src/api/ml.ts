/**
 * Security / ML: anomaly scoring of the CRM's own requests (PLAN.md decision 6, routers/security_ml.py).
 * Status is AMV, scoring is admin only. Natural failures arrive as ApiError: 503 model unavailable or
 * overloaded, 500 schema mismatch, 422 invalid input, 504 timeout. The 422 body {message, errors} is parsed
 * by the shared client: `detail` is the message and `issues` the field errors.
 */
import { get, post, type CallOptions } from "./client";
import type { HttpMethod, MlRole, MlStatus, RecentScoresResult, RequestFeatures, ScoreRecentRequest, ScoreResult } from "./types";

/** Field bounds of backend/app/ml/contract.py; the playground form checks the same ones before sending. */
export const ML_BOUNDS = {
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const satisfies readonly HttpMethod[],
  roles: ["admin", "manager", "viewer", "authenticated", "anonymous"] as const satisfies readonly MlRole[],
  unmatchedRoute: "<unmatched>",
  /** ROUTE_PATTERN: a template with {name} / {name:conv} placeholders, or <unmatched>. No `?`, `%` or spaces. */
  routePattern: /^(?:\/[A-Za-z0-9_.{}:/-]*|<unmatched>)$/,
  routeMaxLength: 200,
  status: { min: 100, max: 599 },
  latencyMs: { min: 0, max: 3_600_000 },
  responseBytes: { min: 0, max: 10 * 1024 ** 3 },
  hour: { min: 0, max: 23 },
  recentLimit: { min: 1, max: 500, default: 50 },
} as const;

export function getMlStatus(opts?: CallOptions): Promise<MlStatus> {
  return get<MlStatus>("/api/ml/status", undefined, opts);
}

/** POST /api/ml/score: one feature vector (admin). */
export function scoreRequest(features: RequestFeatures, opts?: CallOptions): Promise<ScoreResult> {
  return post<ScoreResult>("/api/ml/score", features, opts);
}

/** POST /api/ml/score/recent: the latest `limit` buffered requests, most anomalous first (admin). */
export function scoreRecent(body: ScoreRecentRequest = {}, opts?: CallOptions): Promise<RecentScoresResult> {
  return post<RecentScoresResult>("/api/ml/score/recent", body, opts);
}
