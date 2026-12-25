/** Catalog, enrollments, contracts, installments (routers/commerce.py). */
import { downloadUrl, get, patch, post, type CallOptions } from "./client";
import type { Contract, ContractCreate, Course, CourseCreate, CoursePatch, EnrollIn, Enrollment, InstallmentOut, InstallmentPlanIn, Package, PackageCreate, PackagePatch, Payment } from "./types";

/** Only what is on sale, unless `withdrawn` asks for the rest too (to name courses of past enrollments). */
export function listCourses(opts?: CallOptions, withdrawn = false): Promise<Course[]> {
  return get<Course[]>("/api/courses", withdrawn ? { include_withdrawn: true } : undefined, opts);
}

export function listPackages(opts?: CallOptions, withdrawn = false): Promise<Package[]> {
  return get<Package[]>("/api/packages", withdrawn ? { include_withdrawn: true } : undefined, opts);
}

/** Catalogue changes are for administrators. */
export function createCourse(body: CourseCreate): Promise<Course> {
  return post<Course>("/api/courses", body);
}

export function updateCourse(id: number, body: CoursePatch): Promise<Course> {
  return patch<Course>(`/api/courses/${id}`, body);
}

export function createPackage(body: PackageCreate): Promise<Package> {
  return post<Package>("/api/packages", body);
}

export function updatePackage(id: number, body: PackagePatch): Promise<Package> {
  return patch<Package>(`/api/packages/${id}`, body);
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
