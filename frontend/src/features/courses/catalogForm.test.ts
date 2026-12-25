import { describe, expect, it } from "vitest";
import type { Course, Package } from "../../api/types";
import { catalogErrorText, courseCreateBody, coursePatchBody, draftOf, EMPTY_DRAFT, packagePatchBody, validateCatalog } from "./catalogForm";

const course: Course = { id: 1, code: "PY-101", title: "Python", description: null, price_kzt: "120000.00", is_active: true };
const pkg: Package = { id: 1, code: "PACK", title: "Pack", price_kzt: "200000.00", is_active: true, course_ids: [1, 2] };

describe("catalogue forms", () => {
  it("normalises a new course", () => {
    const draft = { ...EMPTY_DRAFT, code: " py-201 ", title: " API ", price: "125 000,50" };
    expect(validateCatalog(draft, "course", "create")).toEqual({});
    expect(courseCreateBody(draft)).toEqual({ code: "PY-201", title: "API", description: null, price_kzt: "125000.50" });
  });
  it("finds what is missing", () => {
    expect(Object.keys(validateCatalog({ ...EMPTY_DRAFT, code: "ПИ" }, "package", "create"))).toEqual(["code", "title", "price", "courseIds"]);
    expect(validateCatalog({ ...draftOf(course), price: "0" }, "course", "edit").price).toBeDefined();
  });
  it("sends only what changed", () => {
    expect(coursePatchBody(course, draftOf(course))).toEqual({});
    expect(coursePatchBody(course, { ...draftOf(course), price: "130 000", onSale: false })).toEqual({ price_kzt: "130000", is_active: false });
    expect(packagePatchBody(pkg, { ...draftOf(pkg), courseIds: [2, 1] })).toEqual({});
    expect(packagePatchBody(pkg, { ...draftOf(pkg), courseIds: [1, 3] })).toEqual({ course_ids: [1, 3] });
  });
  it("explains why a course cannot be withdrawn", () => {
    expect(catalogErrorText("The course is part of packages on sale: PACK-DEV")[0]).toContain("PACK-DEV");
    expect(catalogErrorText("Other")).toEqual(["Other", "Other"]);
  });
});
