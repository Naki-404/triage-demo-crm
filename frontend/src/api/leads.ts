/** /api/leads (routers/leads.py): reads AMV; create, patch, delete, convert and export AM. */
import { del, downloadUrl, get, patch, post, type CallOptions } from "./client";
import type { Lead, LeadConvertIn, LeadCreate, LeadFunnel, LeadPatch, LeadStage, Page } from "./types";

/**
 * The backend puts `sort` into raw SQL, so the SPA only ever sends one of these columns.
 * Anything else is dropped before the request (see leadSortParam).
 */
export const LEAD_SORT_COLUMNS = ["created_at", "updated_at", "name", "stage", "source"] as const;
export type LeadSortColumn = (typeof LEAD_SORT_COLUMNS)[number];
export type SortDirection = "asc" | "desc";
export type LeadSort = { column: LeadSortColumn; direction: SortDirection };

export function isLeadSortColumn(value: unknown): value is LeadSortColumn {
  return typeof value === "string" && (LEAD_SORT_COLUMNS as readonly string[]).includes(value);
}

/** "name:asc" for a whitelisted column; undefined (server default order) for anything else. */
export function leadSortParam(sort: LeadSort | null | undefined): string | undefined {
  if (!sort || !isLeadSortColumn(sort.column)) return undefined;
  return `${sort.column}:${sort.direction === "desc" ? "desc" : "asc"}`;
}

export type LeadListQuery = {
  stage?: LeadStage;
  q?: string;
  source?: string;
  sort?: LeadSort | null;
  page?: number;
  page_size?: number;
};

export function listLeads(query: LeadListQuery = {}, opts?: CallOptions): Promise<Page<Lead>> {
  const { sort, ...rest } = query;
  return get<Page<Lead>>("/api/leads", { ...rest, sort: leadSortParam(sort) }, opts);
}

export function getLeadFunnel(opts?: CallOptions): Promise<LeadFunnel> {
  return get<LeadFunnel>("/api/leads/funnel", undefined, opts);
}

export function listLeadSources(opts?: CallOptions): Promise<string[]> {
  return get<string[]>("/api/leads/sources", undefined, opts);
}

/** Download link for GET /api/leads/export (AM). */
export function leadsExportUrl(): string {
  return downloadUrl("/api/leads/export");
}

export function getLead(id: number, opts?: CallOptions): Promise<Lead> {
  return get<Lead>(`/api/leads/${id}`, undefined, opts);
}

export function createLead(body: LeadCreate): Promise<Lead> {
  return post<Lead>("/api/leads", body);
}

/** PATCH; a converted lead cannot leave "won" (409). */
export function updateLead(id: number, body: LeadPatch): Promise<Lead> {
  return patch<Lead>(`/api/leads/${id}`, body);
}

export function deleteLead(id: number): Promise<void> {
  return del<void>(`/api/leads/${id}`);
}

export function convertLead(id: number, body: LeadConvertIn): Promise<Lead> {
  return post<Lead>(`/api/leads/${id}/convert`, body);
}
