import { describe, expect, it } from "vitest";
import { dl1Progress, DL1_TASKS } from "./dl1/tasks";
import { routeById } from "../../app/routes";
import { ASSIGNMENTS, findAssignment } from "./registry";

describe("assignments registry", () => {
  it("has unique, URL-safe slugs", () => {
    const slugs = ASSIGNMENTS.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9-]+$/);
  });

  it("starts with DL-1 and has both languages for every text", () => {
    expect(ASSIGNMENTS[0]?.slug).toBe("dl-1");
    for (const a of ASSIGNMENTS) {
      for (const t of [a.title, a.summary]) {
        expect(t.ru.length).toBeGreaterThan(0);
        expect(t.en.length).toBeGreaterThan(0);
      }
    }
  });

  it("gives every assignment its own entry under Lab", () => {
    for (const a of ASSIGNMENTS) {
      const route = routeById(a.slug);
      expect(route?.path).toBe(`/assignments/${a.slug}`);
      expect(route?.nav?.group).toBe("lab");
    }
  });

  it("finds by slug and returns nothing for unknown slugs", () => {
    expect(findAssignment("dl-1")?.code).toBe("DL-1");
    expect(findAssignment("nope")).toBeUndefined();
    expect(findAssignment(undefined)).toBeUndefined();
  });
});

describe("DL-1 progress", () => {
  const saved = { generated_at: "2026-12-18T10:00:00+00:00", data: {} };

  it("counts tasks with a saved artifact", () => {
    expect(dl1Progress({ audit: saved, splits: saved, baselines: saved, mlp: null, test_metrics: null, leakage: null })).toEqual({
      done: 3,
      total: 6,
    });
  });

  it("treats a missing response or missing keys as nothing run", () => {
    expect(dl1Progress(null)).toEqual({ done: 0, total: DL1_TASKS.length });
    expect(dl1Progress({ audit: saved })).toEqual({ done: 1, total: 6 });
  });

  it("covers every artifact the backend returns, once", () => {
    expect(DL1_TASKS.map((t) => t.key)).toEqual(["audit", "splits", "baselines", "mlp", "test_metrics", "leakage"]);
  });
});
