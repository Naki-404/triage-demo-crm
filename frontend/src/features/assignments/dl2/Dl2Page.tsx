/**
 * DL-2: Deep Learning in Cybersecurity, assignment 2. Test results of the two detectors, as the notebooks saved them.
 * One GET /api/deep-learning/assignment-2 (any role); a null file is "not run yet".
 */
import { getDl2Results } from "../../../api/assignments";
import { useSession } from "../../../app/session";
import { tr, type Lang } from "../../../lib/format";
import { useResource } from "../../../lib/useResource";
import { DataState, DataTable, PageHeader, Section, type Column } from "../../../ui";
import { isObj } from "../dl1/artifacts";
import type { AssignmentPageProps } from "../registry";
import { LiveCheck } from "./LiveCheck";
import { modelRows, numberAt, type ModelRow } from "./results";
import styles from "../dl1/Dl1.module.css";

const fixed = (v: number | undefined, digits = 4) => (v === undefined ? "—" : v.toFixed(digits));
const percent = (v: number | undefined) => (v === undefined ? "—" : `${(100 * v).toFixed(3)}%`);

function MetricsTable({ caption, rows, lang }: { caption: string; rows: ModelRow[]; lang: Lang }) {
  const columns: Column<ModelRow>[] = [
    { id: "model", header: tr(lang, "Модель", "Model"), cell: (r) => r.model },
    { id: "pr_auc", header: "PR-AUC", align: "end", cell: (r) => fixed(r.metrics.pr_auc) },
    { id: "f1", header: "F1", align: "end", cell: (r) => fixed(r.metrics.f1) },
    { id: "precision", header: "Precision", align: "end", cell: (r) => fixed(r.metrics.precision) },
    { id: "recall", header: "Recall", align: "end", cell: (r) => fixed(r.metrics.recall) },
    { id: "fpr", header: "FPR", align: "end", cell: (r) => percent(r.metrics.fpr) },
  ];
  return <DataTable caption={caption} columns={columns} rows={rows} rowKey={(r) => r.model} />;
}

function NotRun({ notebook }: { notebook: string }) {
  const { lang } = useSession();
  return (
    <p className={styles.notRun}>
      {tr(lang, "Ещё не запускали. Результаты появятся после запуска", "Not run yet. Results appear after running")}{" "}
      <code>{notebook}</code>
    </p>
  );
}

function Phishing({ data }: { data: unknown }) {
  const { lang } = useSession();
  if (!isObj(data)) return <NotRun notebook="part1_phishing.ipynb" />;
  return (
    <div className={styles.stack}>
      <dl className={styles.facts}>
        <dt>{tr(lang, "URL всего", "URLs")}</dt>
        <dd>{numberAt(data, "rows") ?? "—"}</dd>
        <dt>{tr(lang, "Параметров CNN", "CNN parameters")}</dt>
        <dd>{numberAt(data, "parameters") ?? "—"}</dd>
        <dt>{tr(lang, "Проверка формата (val PR-AUC)", "Format check (val PR-AUC)")}</dt>
        <dd>
          {fixed(numberAt(data, "val_PR_AUC_raw"))} → {fixed(numberAt(data, "val_PR_AUC_normalised"))}
        </dd>
      </dl>
      <MetricsTable caption={tr(lang, "URL: тестовая выборка", "URLs: test split")} rows={modelRows(data.test)} lang={lang} />
    </div>
  );
}

function Logs({ data }: { data: unknown }) {
  const { lang } = useSession();
  if (!isObj(data)) return <NotRun notebook="part2_logs.ipynb" />;
  return (
    <div className={styles.stack}>
      <dl className={styles.facts}>
        <dt>{tr(lang, "Блоков в выборке", "Sampled blocks")}</dt>
        <dd>{numberAt(data, "sample") ?? "—"}</dd>
        <dt>{tr(lang, "Параметров LSTM", "LSTM parameters")}</dt>
        <dd>{numberAt(data, "parameters") ?? "—"}</dd>
        <dt>{tr(lang, "Порядок событий перемешан (PR-AUC)", "Events shuffled (PR-AUC)")}</dt>
        <dd>
          {fixed(numberAt(data, "order_test", "all test blocks", "PR-AUC original"))} →{" "}
          {fixed(numberAt(data, "order_test", "all test blocks", "PR-AUC shuffled"))}
        </dd>
      </dl>
      <MetricsTable caption={tr(lang, "Логи HDFS: тестовая выборка", "HDFS logs: test split")} rows={modelRows(data.test)} lang={lang} />
    </div>
  );
}

export function Dl2Page({ assignment }: AssignmentPageProps) {
  const { lang, can } = useSession();
  const allowed = can("assignments.read");
  const results = useResource((signal) => getDl2Results({ signal }), [], allowed);

  return (
    <>
      <PageHeader
        back={{ to: "/assignments", label: tr(lang, "Все задания", "All assignments") }}
        title={assignment.course}
        subtitle={tr(lang, assignment.title.ru, assignment.title.en)}
        meta={`${assignment.code} · PhiUSIIL, HDFS_v1 · 25 ${tr(lang, "баллов", "points")}`}
      />
      {allowed && (
        <div className={styles.results}>
          <Section title={tr(lang, "Проверить самому", "Try it yourself")}>
            <LiveCheck />
          </Section>
          <DataState resource={results} loadingLabel={tr(lang, "Загружаем результаты ноутбуков…", "Loading notebook results…")}>
            {(data) => (
              <>
                <Section title={tr(lang, "Часть 1. Фишинговые URL", "Part 1. Phishing URLs")}>
                  <Phishing data={data.part1} />
                </Section>
                <Section title={tr(lang, "Часть 2. Аномалии в логах", "Part 2. Log anomalies")}>
                  <Logs data={data.part2} />
                </Section>
              </>
            )}
          </DataState>
        </div>
      )}
    </>
  );
}
