/** Desk lists (routers/reports.py): dashboard, contracts, payments; sign and take payment are AM. */
import { get, post, type CallOptions } from "./client";
import type { ContractDetail, ContractRow, ContractStatus, Dashboard, DeskPaymentIn, Page, PaymentPage, PaymentStatus } from "./types";

export function getDashboard(opts?: CallOptions): Promise<Dashboard> {
  return get<Dashboard>("/api/dashboard", undefined, opts);
}

export type ContractListQuery = { status?: ContractStatus; q?: string; overdue?: boolean; page?: number; page_size?: number };

export function listContracts(query: ContractListQuery = {}, opts?: CallOptions): Promise<Page<ContractRow>> {
  return get<Page<ContractRow>>("/api/contracts", query, opts);
}

export function getContract(id: number, opts?: CallOptions): Promise<ContractDetail> {
  return get<ContractDetail>(`/api/contracts/${id}`, undefined, opts);
}

export function signContract(id: number): Promise<ContractDetail> {
  return post<ContractDetail>(`/api/contracts/${id}/sign`);
}

export function takePayment(id: number, body: DeskPaymentIn): Promise<ContractDetail> {
  return post<ContractDetail>(`/api/contracts/${id}/payments`, body);
}

export type PaymentListQuery = { status?: PaymentStatus; q?: string; page?: number; page_size?: number };

export function listPayments(query: PaymentListQuery = {}, opts?: CallOptions): Promise<PaymentPage> {
  return get<PaymentPage>("/api/payments", query, opts);
}
