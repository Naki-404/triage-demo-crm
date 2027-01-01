import { describe, expect, it } from "vitest";
import { label, mean, midtermProgress, numberIn, rowsAt } from "./results";

const files = import.meta.glob("../../../../../Deep Learning/artifacts/midterm/results.json", { query: "?raw", import: "default", eager: true });
const saved = JSON.parse(Object.values(files)[0] as string) as unknown;

describe("midterm results", () => {
  it("keeps text and finite numbers and never throws", () => {
    expect(rowsAt({ a: [{ x: 1, y: "b", z: null, w: [1] }, 5, null] }, "a")).toEqual([{ x: 1, y: "b" }]);
    for (const odd of [null, undefined, 3, [], { a: {} }]) expect(rowsAt(odd, "a")).toEqual([]);
    expect(numberIn({ x: "1" }, "x")).toBeUndefined();
    expect(mean([1, undefined, 3])).toBe(2);
    expect(mean([])).toBeUndefined();
  });

  it("counts the steps that have numbers", () => {
    expect(midtermProgress(null)).toEqual({ done: 0, total: 3 });
    expect(midtermProgress({ split: [{ rows: 1 }], baselines: [] })).toEqual({ done: 1, total: 3 });
    expect(midtermProgress(saved)).toEqual({ done: 3, total: 3 });
  });

  it("has a Russian name for everything the notebook saved", () => {
    const names = (["shortcuts.trait", "cleaning.step", "leakage_checks.pair", "audit.variant"] as const).flatMap((path) => {
      const [list, key] = path.split(".") as [string, string];
      return rowsAt(saved, list).map((row) => row[key]);
    });
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) expect(label("ru", name), String(name)).toMatch(/[а-яё]/i);
    expect(label("en", "random split")).toBe("random split");
    expect(label("ru", "something new")).toBe("something new");
  });
});
