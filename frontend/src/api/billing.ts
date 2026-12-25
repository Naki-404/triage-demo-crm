/** Refunds and contract share links (routers/billing.py). */
import { get, post, type CallOptions } from "./client";
import type { Refund, RefundIn, SharedContract, ShareLink } from "./types";

export function listRefunds(paymentId: number, opts?: CallOptions): Promise<Refund[]> {
  return get<Refund[]>(`/api/payments/${paymentId}/refunds`, undefined, opts);
}

/** POST refunds (AM). A manager asking for more than MANAGER_REFUND_LIMIT_KZT gets 403. */
export function createRefund(paymentId: number, body: RefundIn): Promise<Refund> {
  return post<Refund>(`/api/payments/${paymentId}/refunds`, body);
}

/** POST /api/contracts/{id}/share (AM): a signed public link for the client. */
export function shareContract(contractId: number): Promise<ShareLink> {
  return post<ShareLink>(`/api/contracts/${contractId}/share`);
}

/** GET /api/public/contracts/{id} (no session): `query` is the signed part of the link. */
export function getSharedContract(contractId: number, query: { sig: string; exp: string | null }, opts?: CallOptions): Promise<SharedContract> {
  return get<SharedContract>(`/api/public/contracts/${contractId}`, query, opts);
}
