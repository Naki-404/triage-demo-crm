/** /api/audit (routers/audit.py), admin only. */
import { downloadUrl, get, type CallOptions } from "./client";
import type { AuditPage } from "./types";

export type AuditQuery = { action?: string; user_id?: number; q?: string; page?: number; page_size?: number };

export function listAudit(query: AuditQuery = {}, opts?: CallOptions): Promise<AuditPage> {
  return get<AuditPage>("/api/audit", query, opts);
}

/** Download link for the CSV export with the same filters (no paging). */
export function auditExportUrl(query: Omit<AuditQuery, "page" | "page_size"> = {}): string {
  return downloadUrl("/api/audit/export", query);
}
