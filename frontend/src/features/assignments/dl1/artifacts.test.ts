import { describe, expect, it } from "vitest";
import {
  dedupReconciles,
  leakageKeys,
  parseAudit,
  parseBaselines,
  parseGrid,
  parseLeakage,
  parseMlp,
  parseSplits,
  parseTestMetrics,
  readArtifact,
} from "./artifacts";

describe("readArtifact", () => {
  it("unwraps {generated_at, data}", () => {
    expect(readArtifact({ generated_at: "2026-12-18T09:46:01+00:00", data: { rows: 1 } })).toEqual({
      savedAt: "2026-12-18T09:46:01+00:00",
      data: { rows: 1 },
    });
  });

  it("treats null, undefined and a file without data as not run yet", () => {
    expect(readArtifact(null)).toBeNull();
    expect(readArtifact(undefined)).toBeNull();
    expect(readArtifact({ rows: 1 })).toBeNull();
  });

  it("keeps an artifact without a timestamp", () => {
    expect(readArtifact({ data: [] })).toEqual({ savedAt: null, data: [] });
  });
});

describe("parseAudit", () => {
  const audit = parseAudit({
    rows: 2830743,
    features: 78,
    label_counts: { DDoS: 128027, BENIGN: 2273097, Heartbleed: 11, odd: "x" },
    exact_duplicates: 331200,
    constant_columns: ["Bwd PSH Flags", 3],
    table: [{ Finding: "Size", Result: "2,830,743 rows", Conclusion: "float32" }, "junk"],
  });

  it("sorts labels by rows and drops non-numbers", () => {
    expect(audit.labelCounts.map((l) => l.label)).toEqual(["BENIGN", "DDoS", "Heartbleed"]);
  });

  it("reads the findings table and string lists", () => {
    expect(audit.findings).toEqual([{ finding: "Size", result: "2,830,743 rows", conclusion: "float32" }]);
    expect(audit.constantColumns).toEqual(["Bwd PSH Flags"]);
    expect(audit.rows).toBe(2830743);
    expect(audit.conflictingRows).toBeUndefined();
  });

  it("never throws on a wrong shape", () => {
    expect(parseAudit("nope")).toMatchObject({ labelCounts: [], findings: [], constantColumns: [] });
    expect(parseAudit(null).rows).toBeUndefined();
  });
});

describe("parseSplits", () => {
  const splits = parseSplits({
    raw_rows: 2830743,
    exact_duplicates_removed: 630961,
    conflicting_rows_dropped: 622,
    rows_after_dedup: 2199160,
    sizes: [{ split: "train", rows: 1539412, "share_%": 70.0, attack: 235325, benign: 1304087, "attack_%": 15.287 }],
    overlap: { "train & val": 0, "train & test": 0, "val & test": 2 },
  });

  it("reads sizes with the pandas percent keys", () => {
    expect(splits.sizes[0]).toEqual({ split: "train", rows: 1539412, sharePct: 70, attack: 235325, benign: 1304087, attackPct: 15.287 });
  });

  it("lists every overlap pair", () => {
    expect(splits.overlap).toEqual([
      { pair: "train & val", rows: 0 },
      { pair: "train & test", rows: 0 },
      { pair: "val & test", rows: 2 },
    ]);
  });

  it("checks that the dedup ledger adds up", () => {
    expect(dedupReconciles(splits)).toBe(true);
    expect(dedupReconciles({ ...splits, rowsAfterDedup: 1 })).toBe(false);
    expect(dedupReconciles(parseSplits({}))).toBeNull();
  });
});

describe("parseGrid", () => {
  it("collects columns in first-seen order and marks the best val PR-AUC", () => {
    const g = parseGrid([
      { C: 0.1, val_PR_AUC: 0.97 },
      { C: 10, val_PR_AUC: 0.9777, converged: true },
      { C: 100, val_PR_AUC: 0.9776 },
    ]);
    expect(g.columns).toEqual(["C", "val_PR_AUC", "converged"]);
    expect(g.best).toBe(1);
  });

  it("has no best row without scores", () => {
    expect(parseGrid([{ a: 1 }]).best).toBeNull();
    expect(parseGrid(undefined)).toEqual({ columns: [], rows: [], best: null });
  });
});

describe("parseBaselines", () => {
  it("finds every *_grid list and the final fits", () => {
    const b = parseBaselines({
      tuning_rows: 300000,
      logreg_grid: [{ C: 1, val_PR_AUC: 0.97 }],
      hgb_grid: [{ learning_rate: 0.05, val_PR_AUC: 0.9999 }],
      final: {
        logreg: { params: { alpha: 0.1, class_weight: "balanced" }, train_s: 34.3, infer_s_per_10k: 0.00035, val_PR_AUC: 0.9778, train_rows: 1539412 },
        broken: 5,
      },
    });
    expect(b.grids.map((g) => g.key)).toEqual(["logreg", "hgb"]);
    expect(b.finals).toHaveLength(1);
    expect(b.finals[0]).toMatchObject({ key: "logreg", valPrAuc: 0.9778, trainRows: 1539412 });
    expect(b.finals[0]?.params).toEqual([["alpha", 0.1], ["class_weight", "balanced"]]);
  });
});

describe("parseMlp", () => {
  it("reads the notebook 04 payload", () => {
    const m = parseMlp({
      config: { hidden: [256, 128], lr: 0.001, dropout: 0.2 },
      search: [{ hidden: "(256, 128)", lr: 0.001, val_PR_AUC: 0.9998 }],
      seeds: [{ seed: 42, best_epoch: 7, val_PR_AUC: 0.9998 }, { seed: 43, best_epoch: 6, val_PR_AUC: 0.9997 }],
      val_PR_AUC_mean: 0.99975,
      val_PR_AUC_std: 0.00007,
      parameters: 49665,
      train_s_mean: 120.5,
      infer_s_per_10k: 0.002,
      torch: "2.9.0",
      threads: 16,
      history: { "42": { epoch: [1] } },
    });
    expect(m.config[0]).toEqual(["hidden", [256, 128]]);
    expect(m.seeds.rows).toHaveLength(2);
    expect(m.valPrAucMean).toBe(0.99975);
    expect(m.parameters).toBe(49665);
    expect(m.torch).toBe("2.9.0");
  });
});

describe("parseTestMetrics", () => {
  const row = { model: "mlp", "PR-AUC": 0.99, f1: 0.95, train_s: 10 };

  it("accepts the legacy list of rows and normalises metric names", () => {
    const rows = parseTestMetrics([row]);
    expect(rows[0]?.metrics.pr_auc).toBe(0.99);
    expect(rows[0]?.trainS).toBe(10);
  });

  it("accepts a list under models and an object keyed by model", () => {
    expect(parseTestMetrics({ models: [row] })[0]?.model).toBe("mlp");
    expect(parseTestMetrics({ hgb: { pr_auc: 0.98 } })[0]).toMatchObject({ model: "hgb", metrics: { pr_auc: 0.98 } });
    expect(parseTestMetrics("x")).toEqual([]);
  });
});

describe("parseLeakage", () => {
  it("normalises metric names and keeps extra metrics after the standard ones", () => {
    const l = parseLeakage({ naive: { "PR-AUC": 0.999, accuracy: 0.998 }, clean: { pr_auc: 0.98 }, test_rows_with_train_copy: 12 });
    expect(l.naive.pr_auc).toBe(0.999);
    expect(l.testRowsWithTrainCopy).toBe(12);
    expect(leakageKeys(l)).toEqual(["pr_auc", "f1", "precision", "recall", "fpr", "roc_auc", "accuracy"]);
  });
});
