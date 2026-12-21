/** Pure catalogue helpers: what a package is made of and how much it saves against buying the courses one by one. */
import type { Course, Package } from "../../api/types";
import { toNumber } from "../../lib/format";

export type PackageView = {
  pkg: Package;
  courses: Course[];
  /** Course ids the catalogue does not return (e.g. hidden); shown as "#id". */
  missing: number[];
  /** Sum of the separate course prices; null when a course is missing, since the sum would be wrong. */
  separately: number | null;
  /** separately − package price, only when positive. */
  saving: number | null;
};

export function packageView(pkg: Package, byId: ReadonlyMap<number, Course>): PackageView {
  const courses: Course[] = [];
  const missing: number[] = [];
  for (const id of pkg.course_ids) {
    const course = byId.get(id);
    if (course) courses.push(course);
    else missing.push(id);
  }
  const separately = missing.length ? null : courses.reduce((sum, c) => sum + toNumber(c.price_kzt), 0);
  const diff = separately === null ? 0 : separately - toNumber(pkg.price_kzt);
  return { pkg, courses, missing, separately, saving: diff > 0 ? diff : null };
}

/** Active entries first, then by code, so the catalogue reads the same every time. */
export function byActiveThenCode<T extends { is_active: boolean; code: string }>(a: T, b: T): number {
  if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
  return a.code.localeCompare(b.code);
}
