/** Catalog, enrollments, contracts, installments (routers/commerce.py). */
import { downloadUrl, get, post, type CallOptions } from "./client";
import type { Contract, ContractCreate, Course, EnrollIn, Enrollment, InstallmentOut, InstallmentPlanIn, Package, Payment } from "./types";

export function listCourses(opts?: CallOptions): Promise<Course[]> {
  return get<Course[]>("/api/courses", undefined, opts);
}

export function listPackages(opts?: CallOptions): Promise<Package[]> {
  return get<Package[]>("/api/packages", undefined, opts);
}

/** POST /api/enrollments (AM): a course or a package; a package yields several enrollments. */
export function enroll(body: EnrollIn): Promise<Enrollment[]> {
  return post<Enrollment[]>("/api/enrollments", body);
}

export function listClientEnrollments(clientId: number, opts?: CallOptions): Promise<Enrollment[]> {
  return get<Enrollment[]>(`/api/clients/${clientId}/enrollments`, undefined, opts);
}

export function createContract(body: ContractCreate): Promise<Contract> {
  return post<Contract>("/api/contracts", body);
}

export function listClientContracts(clientId: number, opts?: CallOptions): Promise<Contract[]> {
  return get<Contract[]>(`/api/clients/${clientId}/contracts`, undefined, opts);
}

export function planInstallments(contractId: number, body: InstallmentPlanIn): Promise<InstallmentOut[]> {
  return post<InstallmentOut[]>(`/api/contracts/${contractId}/installments`, body);
}

export function listInstallments(contractId: number, opts?: CallOptions): Promise<InstallmentOut[]> {
  return get<InstallmentOut[]>(`/api/contracts/${contractId}/installments`, undefined, opts);
}

export function listContractPayments(contractId: number, opts?: CallOptions): Promise<Payment[]> {
  return get<Payment[]>(`/api/contracts/${contractId}/payments`, undefined, opts);
}

/** Download link for the 1C XML export (AM). */
export function contract1cExportUrl(contractId: number): string {
  return downloadUrl(`/api/contracts/${contractId}/export/1c`);
}
