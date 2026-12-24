import { describe, expect, it } from "vitest";
import { dl2Progress, modelRows, numberAt } from "./results";

describe("DL-2 results", () => {
  it("normalises metric names and drops non-numbers", () => {
    expect(modelRows({ LSTM: { "PR-AUC": 0.9, FPR: 0.1, note: "x" }, bad: 1 })).toEqual([
      { model: "LSTM", metrics: { pr_auc: 0.9, fpr: 0.1 } },
    ]);
    expect(modelRows(null)).toEqual([]);
  });

  it("reads nested numbers without throwing", () => {
    expect(numberAt({ a: { b: 2 } }, "a", "b")).toBe(2);
    expect(numberAt({ a: null }, "a", "b")).toBeUndefined();
  });

  it("counts the saved files", () => {
    expect(dl2Progress({ part1: {}, part2: null })).toEqual({ done: 1, total: 2 });
    expect(dl2Progress(null)).toEqual({ done: 0, total: 2 });
  });
});
