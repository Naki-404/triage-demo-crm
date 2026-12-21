/** /api/customers (routers/customers.py). Write calls and tax/export are AM only. */
import { downloadUrl, get, patch, post, type CallOptions } from "./client";
import type { Client, ClientCreate, ClientList, ClientUpdate, TaxStatus } from "./types";

export type ClientListQuery = { q?: string; page?: number; page_size?: number };

export function listClients(query: ClientListQuery = {}, opts?: CallOptions): Promise<ClientList> {
  return get<ClientList>("/api/customers", { page: query.page ?? 1, page_size: query.page_size ?? 20, q: query.q }, opts);
}

/** GET /api/customers/search: exactly one of name or iin. */
export function searchClients(by: { name: string } | { iin: string }, opts?: CallOptions): Promise<Client[]> {
  return get<Client[]>("/api/customers/search", by, opts);
}

export function getClient(id: number, opts?: CallOptions): Promise<Client> {
  return get<Client>(`/api/customers/${id}`, undefined, opts);
}

export function createClient(body: ClientCreate): Promise<Client> {
  return post<Client>("/api/customers", body);
}

export function updateClient(id: number, body: ClientUpdate): Promise<Client> {
  return patch<Client>(`/api/customers/${id}`, body);
}

/** GET /api/customers/{id}/tax (AM only; never call it for a viewer). 503/504 when the tax service fails. */
export function getClientTax(id: number, opts?: CallOptions): Promise<TaxStatus> {
  return get<TaxStatus>(`/api/customers/${id}/tax`, undefined, opts);
}

/** Download link for GET /api/customers/export (AM only). */
export function clientsExportUrl(fmt: "csv" | "xlsx"): string {
  return downloadUrl("/api/customers/export", { fmt });
}
