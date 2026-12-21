/**
 * Audit filters live in the address bar (?action=&user=&q=&page=) so a filtered view can be shared.
 * These helpers turn the search params into the GET /api/audit query and back, within the backend limits.
 */
import type { AuditQuery } from "../../api/audit";
import { positiveInt } from "../../lib/params";

export const AUDIT_PAGE_SIZE = 50;
/** Query(max_length=...) limits in routers/audit.py. */
const ACTION_MAX = 64;
const Q_MAX = 100;

export type AuditFilters = { action: string; userId: number | null; q: string; page: number };

export function filtersFromParams(params: URLSearchParams): AuditFilters {
  return {
    action: (params.get("action") ?? "").trim().slice(0, ACTION_MAX),
    userId: positiveInt(params.get("user")),
    q: (params.get("q") ?? "").trim().slice(0, Q_MAX),
    page: positiveInt(params.get("page")) ?? 1,
  };
}

/** Only non-default values, so the address bar stays short. */
export function paramsFromFilters(filters: AuditFilters): Record<string, string> {
  const out: Record<string, string> = {};
  if (filters.action) out.action = filters.action;
  if (filters.userId !== null) out.user = String(filters.userId);
  if (filters.q) out.q = filters.q;
  if (filters.page > 1) out.page = String(filters.page);
  return out;
}

/** Filters for both the list and the CSV export (the export has no paging). */
export function exportQuery(filters: AuditFilters): Omit<AuditQuery, "page" | "page_size"> {
  const query: Omit<AuditQuery, "page" | "page_size"> = {};
  if (filters.action) query.action = filters.action;
  if (filters.userId !== null) query.user_id = filters.userId;
  if (filters.q) query.q = filters.q;
  return query;
}

export function listQuery(filters: AuditFilters): AuditQuery {
  return { ...exportQuery(filters), page: filters.page, page_size: AUDIT_PAGE_SIZE };
}

export function hasFilters(filters: AuditFilters): boolean {
  return Boolean(filters.action || filters.userId !== null || filters.q);
}

/** "user.created" -> ["user", "created"]: the group is shown quieter than the verb. */
export function splitAction(action: string): readonly [group: string, verb: string] {
  const dot = action.indexOf(".");
  return dot > 0 ? [action.slice(0, dot + 1), action.slice(dot + 1)] : ["", action];
}
