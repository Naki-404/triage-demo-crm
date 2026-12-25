/** Pure rules of the client's contract page: the link and what is due next. */
import type { SharedContract } from "../../api/types";
import { daysSince } from "../../lib/format";

export type LinkQuery = { sig: string; exp: string | null };

/** The signed part of the link, "#exp=…&sig=…"; null when there is no signature in it. */
export function linkQuery(hash: string): LinkQuery | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const sig = params.get("sig");
  return sig ? { sig, exp: params.get("exp") } : null;
}

/** A draft is not agreed yet and a cancelled contract asks for nothing, so neither shows a sum to pay. */
export function owesMoney(status: SharedContract["status"]): boolean {
  return status === "active" || status === "completed";
}

type Installment = SharedContract["schedule"][number];

/** Late only while the contract is active: a cancelled one asks for nothing. */
export function isLate(i: Installment, status: SharedContract["status"], today: Date = new Date()): boolean {
  if (status !== "active") return false;
  return i.status === "overdue" || (i.status === "scheduled" && (daysSince(i.due_date, today) ?? 0) > 0);
}

/** The installment to pay next: the earliest open one of an active contract. */
export function nextInstallment(c: Pick<SharedContract, "status" | "schedule">): Installment | null {
  if (c.status !== "active") return null;
  return c.schedule.find((i) => i.status === "scheduled" || i.status === "overdue") ?? null;
}
