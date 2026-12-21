import { describe, expect, it } from "vitest";
import type { Course, Package } from "../../api/types";
import { byActiveThenCode, packageView } from "./catalog";

const course = (id: number, code: string, price: string, is_active = true): Course => ({ id, code, title: code, description: null, price_kzt: price, is_active });
const pkg = (ids: number[], price: string): Package => ({ id: 1, code: "PKG", title: "Pack", price_kzt: price, is_active: true, course_ids: ids });

describe("packageView", () => {
  const byId = new Map([course(1, "PY", "150000.00"), course(2, "SQL", "100000.00")].map((c) => [c.id, c]));
  it("adds up the separate prices and the saving", () => {
    const v = packageView(pkg([1, 2], "200000.00"), byId);
    expect(v.courses.map((c) => c.code)).toEqual(["PY", "SQL"]);
    expect(v.separately).toBe(250000);
    expect(v.saving).toBe(50000);
  });
  it("shows no saving when the package is not cheaper", () => {
    expect(packageView(pkg([1, 2], "260000"), byId).saving).toBeNull();
  });
  it("does not add up a package with a course the catalogue lacks", () => {
    const v = packageView(pkg([1, 9], "100000"), byId);
    expect(v.missing).toEqual([9]);
    expect(v.separately).toBeNull();
    expect(v.saving).toBeNull();
  });
});

describe("byActiveThenCode", () => {
  it("puts active entries first, then sorts by code", () => {
    const list = [course(1, "B", "1", false), course(2, "C", "1"), course(3, "A", "1")].sort(byActiveThenCode);
    expect(list.map((c) => c.code)).toEqual(["A", "C", "B"]);
  });
});
