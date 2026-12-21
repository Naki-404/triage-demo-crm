/**
 * Payloads of the DL-1 notebook artifacts (`save_artifact(name, payload)` in `Deep Learning/notebooks/*`).
 * The backend returns each file as it is, so every parser takes `unknown` and keeps only what it recognises:
 * a missing or odd field becomes `undefined` or an empty list, never an exception.
 */

type Obj = Record<string, unknown>;

export function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function numOf(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function strOf(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function objList(v: unknown): Obj[] {
  return Array.isArray(v) ? v.filter(isObj) : [];
}

/** The first present value among several spellings of one key ("Finding" / "finding"). */
function pick(o: Obj, ...keys: string[]): unknown {
  for (const k of keys) if (k in o) return o[k];
  return undefined;
}

/** "PR-AUC", "pr_auc", "PR_AUC" all become "pr_auc". */
export function metricKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

/** A {name: number} map with normalised metric keys; non-numbers are dropped. */
function metricRecord(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    const n = numOf(x);
    if (n !== undefined) out[metricKey(k)] = n;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ envelope
export type SavedArtifact = { savedAt: string | null; data: unknown };

/** `{generated_at, data}` from the API; null for "not run yet" (or a file without a payload). */
export function readArtifact(raw: unknown): SavedArtifact | null {
  if (!isObj(raw) || !("data" in raw)) return null;
  return { savedAt: strOf(raw.generated_at) ?? null, data: raw.data };
}

// ------------------------------------------------------------------------------------------------ Task 1
export type AuditFinding = { finding: string; result: string; conclusion: string };
export type LabelCount = { label: string; rows: number };

export type AuditData = {
  rows?: number;
  features?: number;
  exactDuplicates?: number;
  conflictingVectors?: number;
  conflictingRows?: number;
  crossDayVectors?: number;
  invalidRows?: number;
  negativeRows?: number;
  negativeSentinelOnly?: number;
  negativeOther?: number;
  brokenLabelRows?: number;
  constantColumns: string[];
  identicalCopies: string[];
  /** Sorted by rows, largest first. */
  labelCounts: LabelCount[];
  findings: AuditFinding[];
};

export function parseAudit(data: unknown): AuditData {
  const d = isObj(data) ? data : {};
  const labels = isObj(d.label_counts) ? d.label_counts : {};
  return {
    rows: numOf(d.rows),
    features: numOf(d.features),
    exactDuplicates: numOf(d.exact_duplicates),
    conflictingVectors: numOf(d.conflicting_vectors),
    conflictingRows: numOf(d.conflicting_rows),
    crossDayVectors: numOf(d.cross_day_vectors),
    invalidRows: numOf(d.invalid_rows),
    negativeRows: numOf(d.negative_rows),
    negativeSentinelOnly: numOf(d.negative_rows_sentinel_only),
    negativeOther: numOf(d.negative_rows_other),
    brokenLabelRows: numOf(d.broken_label_rows),
    constantColumns: strList(d.constant_columns),
    identicalCopies: strList(d.identical_copies),
    labelCounts: Object.entries(labels)
      .flatMap(([label, n]) => (typeof n === "number" && Number.isFinite(n) ? [{ label, rows: n }] : []))
      .sort((a, b) => b.rows - a.rows),
    findings: objList(d.table).map((r) => ({
      finding: String(pick(r, "Finding", "finding") ?? ""),
      result: String(pick(r, "Result", "result") ?? ""),
      conclusion: String(pick(r, "Conclusion", "conclusion") ?? ""),
    })),
  };
}

// ------------------------------------------------------------------------------------------------ Task 2
export type SplitSize = { split: string; rows?: number; sharePct?: number; attack?: number; benign?: number; attackPct?: number };
export type SplitOverlap = { pair: string; rows: number };

export type SplitsData = {
  rawRows?: number;
  exactDuplicatesRemoved?: number;
  rowsAfterExactDedup?: number;
  conflictingVectors?: number;
  conflictingRowsDropped?: number;
  rowsAfterDedup?: number;
  featureColumnsRaw?: number;
  featureColumnsClean?: number;
  featureColumnsModel?: number;
  constantRemoved: string[];
  sizes: SplitSize[];
  overlap: SplitOverlap[];
  seed?: number;
};

export function parseSplits(data: unknown): SplitsData {
  const d = isObj(data) ? data : {};
  const overlap = isObj(d.overlap) ? d.overlap : {};
  return {
    rawRows: numOf(d.raw_rows),
    exactDuplicatesRemoved: numOf(d.exact_duplicates_removed),
    rowsAfterExactDedup: numOf(d.rows_after_exact_dedup),
    conflictingVectors: numOf(d.conflicting_vectors),
    conflictingRowsDropped: numOf(d.conflicting_rows_dropped),
    rowsAfterDedup: numOf(d.rows_after_dedup),
    featureColumnsRaw: numOf(d.feature_columns_raw),
    featureColumnsClean: numOf(d.feature_columns_clean),
    featureColumnsModel: numOf(d.feature_columns_model),
    constantRemoved: strList(d.constant_removed),
    sizes: objList(d.sizes).map((r) => ({
      split: String(pick(r, "split", "index") ?? "?"),
      rows: numOf(r.rows),
      sharePct: numOf(pick(r, "share_%", "share_pct")),
      attack: numOf(r.attack),
      benign: numOf(r.benign),
      attackPct: numOf(pick(r, "attack_%", "attack_pct")),
    })),
    overlap: Object.entries(overlap).flatMap(([pair, n]) => (typeof n === "number" ? [{ pair, rows: n }] : [])),
    seed: numOf(d.seed),
  };
}

/** The dedup ledger adds up: raw − exact duplicates − conflicting rows = rows after dedup. null if a figure is missing. */
export function dedupReconciles(s: SplitsData): boolean | null {
  const { rawRows, exactDuplicatesRemoved, conflictingRowsDropped, rowsAfterDedup } = s;
  if (rawRows === undefined || exactDuplicatesRemoved === undefined || conflictingRowsDropped === undefined || rowsAfterDedup === undefined) {
    return null;
  }
  return rawRows - exactDuplicatesRemoved - conflictingRowsDropped === rowsAfterDedup;
}

// ------------------------------------------------------------------------------------------------ grids (Tasks 3, 4)
/** A records table from `DataFrame.to_dict(orient="records")`; columns in first-seen order. */
export type Grid = { columns: string[]; rows: Obj[]; best: number | null };

export const SCORE_KEY = "val_PR_AUC";

/** `best` is the index of the row with the highest validation PR-AUC (the notebooks select on it). */
export function parseGrid(v: unknown, scoreKey = SCORE_KEY): Grid {
  const rows = objList(v);
  const columns: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);
  let best: number | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < rows.length; i++) {
    const s = numOf(rows[i]?.[scoreKey]);
    if (s !== undefined && s > bestScore) {
      best = i;
      bestScore = s;
    }
  }
  return { columns, rows, best };
}

// ------------------------------------------------------------------------------------------------ Task 3
export type FinalModel = {
  key: string;
  valPrAuc?: number;
  trainS?: number;
  inferSPer10k?: number;
  trainRows?: number;
  params: [string, unknown][];
};

export type BaselinesData = {
  tuningRows?: number;
  /** Every `<model>_grid` list, in file order. */
  grids: { key: string; grid: Grid }[];
  finals: FinalModel[];
};

export function parseBaselines(data: unknown): BaselinesData {
  const d = isObj(data) ? data : {};
  const final = isObj(d.final) ? d.final : {};
  return {
    tuningRows: numOf(d.tuning_rows),
    grids: Object.entries(d)
      .filter(([k, v]) => k.endsWith("_grid") && Array.isArray(v))
      .map(([k, v]) => ({ key: k.slice(0, -"_grid".length), grid: parseGrid(v) })),
    finals: Object.entries(final).flatMap(([key, v]) => {
      if (!isObj(v)) return [];
      return [{
        key,
        valPrAuc: numOf(pick(v, "val_PR_AUC", "val_pr_auc")),
        trainS: numOf(v.train_s),
        inferSPer10k: numOf(v.infer_s_per_10k),
        trainRows: numOf(v.train_rows),
        params: isObj(v.params) ? Object.entries(v.params) : [],
      }];
    }),
  };
}

// ------------------------------------------------------------------------------------------------ Task 4
export type MlpData = {
  config: [string, unknown][];
  search: Grid;
  seeds: Grid;
  valPrAucMean?: number;
  valPrAucStd?: number;
  parameters?: number;
  trainSMean?: number;
  trainSTotal?: number;
  inferSPer10k?: number;
  torch?: string;
  threads?: number;
};

export function parseMlp(data: unknown): MlpData {
  const d = isObj(data) ? data : {};
  return {
    config: isObj(d.config) ? Object.entries(d.config) : [],
    search: parseGrid(d.search),
    seeds: parseGrid(d.seeds),
    valPrAucMean: numOf(d.val_PR_AUC_mean),
    valPrAucStd: numOf(d.val_PR_AUC_std),
    parameters: numOf(d.parameters),
    trainSMean: numOf(d.train_s_mean),
    trainSTotal: numOf(d.train_s_total),
    inferSPer10k: numOf(d.infer_s_per_10k),
    torch: strOf(d.torch),
    threads: numOf(d.threads),
  };
}

// ------------------------------------------------------------------------------------------------ Task 5
export const METRIC_KEYS = ["pr_auc", "f1", "precision", "recall", "fpr", "roc_auc"] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export type TestMetricRow = { model: string; metrics: Record<string, number>; trainS?: number; inferSPer10k?: number };

function metricRow(model: string, r: Obj): TestMetricRow {
  return { model, metrics: metricRecord(r), trainS: numOf(r.train_s), inferSPer10k: numOf(r.infer_s_per_10k) };
}

/**
 * The legacy page expected a list of rows with a `model` field. Also accepted: a list under
 * `models` / `rows` / `table`, or an object keyed by model name.
 */
export function parseTestMetrics(data: unknown): TestMetricRow[] {
  const list = Array.isArray(data)
    ? data
    : isObj(data)
      ? (["models", "rows", "table"].map((k) => data[k]).find(Array.isArray) ?? null)
      : null;
  if (list) return objList(list).map((r, i) => metricRow(String(pick(r, "model", "name") ?? `#${i + 1}`), r));
  if (isObj(data)) return Object.entries(data).flatMap(([model, r]) => (isObj(r) ? [metricRow(model, r)] : []));
  return [];
}

// ------------------------------------------------------------------------------------------------ Task 6
export type LeakageData = {
  naive: Record<string, number>;
  clean: Record<string, number>;
  testRowsWithTrainCopy?: number;
  testRowsTotal?: number;
};

export function parseLeakage(data: unknown): LeakageData {
  const d = isObj(data) ? data : {};
  return {
    naive: metricRecord(d.naive),
    clean: metricRecord(d.clean),
    testRowsWithTrainCopy: numOf(d.test_rows_with_train_copy),
    testRowsTotal: numOf(d.test_rows_total),
  };
}

/** METRIC_KEYS first, then any other metric either side reports, so nothing the notebook saved is hidden. */
export function leakageKeys(l: LeakageData): string[] {
  const extra = [...Object.keys(l.naive), ...Object.keys(l.clean)].filter((k) => !(METRIC_KEYS as readonly string[]).includes(k));
  return [...METRIC_KEYS, ...new Set(extra)];
}
