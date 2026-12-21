import { useSession } from "../../../../app/session";
import { tr } from "../../../../lib/format";
import { DataTable, Num, type Column } from "../../../../ui";
import { METRIC_KEYS, leakageKeys, parseLeakage, parseTestMetrics, type TestMetricRow } from "../artifacts";
import { count, fixed, msPer10k, seconds, signed } from "../format";
import { NoKnownFields } from "../TaskSection";
import { modelName } from "./BaselinesResults";
import styles from "../Dl1.module.css";

const METRIC_LABELS: Record<string, string> = {
  pr_auc: "PR-AUC",
  f1: "F1",
  precision: "Precision",
  recall: "Recall",
  fpr: "FPR",
  roc_auc: "ROC-AUC",
};

const metricLabel = (k: string) => METRIC_LABELS[k] ?? k;

/** Task 5: the test-set comparison; 5 decimals, because 4 would round a ROC-AUC of 0.999989 to 1. */
export function TestMetricsResults({ data }: { data: unknown }) {
  const { lang } = useSession();
  const rows = parseTestMetrics(data);
  if (rows.length === 0) return <NoKnownFields />;
  const columns: Column<TestMetricRow>[] = [
    { id: "model", header: tr(lang, "Модель", "Model"), cell: (r) => modelName(r.model, lang) },
    ...METRIC_KEYS.map((k): Column<TestMetricRow> => ({ id: k, header: metricLabel(k), align: "end", cell: (r) => fixed(r.metrics[k], 5) })),
    { id: "train", header: tr(lang, "Обучение, с", "Train, s"), align: "end", cell: (r) => seconds(r.trainS) },
    { id: "infer", header: tr(lang, "Инференс 10k, мс", "Infer 10k, ms"), align: "end", cell: (r) => msPer10k(r.inferSPer10k) },
  ];
  return (
    <DataTable
      caption={tr(lang, "Тестовый сплит, порог выбран на val", "Test split, threshold chosen on val")}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.model}
    />
  );
}

type LeakRow = { key: string; naive?: number; clean?: number };

/** Task 6: naive versus clean pipeline; Δ = naive − clean, each side measured on its own test set. */
export function LeakageResults({ data }: { data: unknown }) {
  const { lang } = useSession();
  const l = parseLeakage(data);
  const keys = leakageKeys(l).filter((k) => k in l.naive || k in l.clean);
  if (keys.length === 0 && l.testRowsWithTrainCopy === undefined) return <NoKnownFields />;
  const rows: LeakRow[] = keys.map((key) => ({ key, naive: l.naive[key], clean: l.clean[key] }));

  return (
    <div className={styles.stack}>
      {rows.length > 0 && (
        <DataTable<LeakRow>
          caption={tr(lang, "Наивный и чистый пайплайн на тесте", "Naive and clean pipeline on the test set")}
          columns={[
            { id: "metric", header: tr(lang, "Метрика", "Metric"), cell: (r) => metricLabel(r.key) },
            { id: "naive", header: tr(lang, "Наивный", "Naive"), align: "end", cell: (r) => fixed(r.naive, 5) },
            { id: "clean", header: tr(lang, "Чистый", "Clean"), align: "end", cell: (r) => fixed(r.clean, 5) },
            {
              id: "delta",
              header: <abbr title={tr(lang, "наивный минус чистый", "naive minus clean")}>Δ</abbr>,
              align: "end",
              cell: (r) => (r.naive !== undefined && r.clean !== undefined ? signed(r.naive - r.clean, 5) : "—"),
            },
          ]}
          rows={rows}
          rowKey={(r) => r.key}
        />
      )}
      {l.testRowsWithTrainCopy !== undefined && (
        <p className={styles.line}>
          {tr(lang, "Строк теста с точной копией в train:", "Test rows with an exact copy in train:")}{" "}
          <Num>
            {count(l.testRowsWithTrainCopy)}
            {l.testRowsTotal !== undefined && ` / ${count(l.testRowsTotal)}`}
          </Num>
        </p>
      )}
    </div>
  );
}
