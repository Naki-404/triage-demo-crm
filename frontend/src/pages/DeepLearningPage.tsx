import { useEffect, useState } from "react";
import { request } from "../api/client";
import { Empty, PageHead, SectionHead } from "../components/ui";
import { Lang, tr } from "../format";

type Artifact<T> = { generated_at: string; data: T } | null;
type MetricRow = {
  model: string;
  pr_auc: number;
  f1: number;
  precision: number;
  recall: number;
  fpr: number;
  roc_auc: number;
  train_s?: number;
  infer_s_per_10k?: number;
};
type LeakageData = {
  naive: Record<string, number>;
  clean: Record<string, number>;
  test_rows_with_train_copy?: number;
  test_rows_total?: number;
};
type Results = {
  audit: Artifact<unknown>;
  splits: Artifact<unknown>;
  baselines: Artifact<unknown>;
  mlp: Artifact<unknown>;
  test_metrics: Artifact<MetricRow[]>;
  leakage: Artifact<LeakageData>;
};

const TASKS: { key: keyof Results; nb: string; ru: string; en: string; ruSub: string; enSub: string; pts: string }[] = [
  { key: "audit", nb: "01_audit", ru: "Задача 1. Аудит данных", en: "Task 1. Data audit", ruSub: "Дубликаты, конфликты меток, NaN/Inf, константные колонки", enSub: "Duplicates, label conflicts, NaN/Inf, constant columns", pts: "1" },
  { key: "splits", nb: "02_cleaning_splits", ru: "Задача 2. Очистка и сплиты", en: "Task 2. Cleaning and splits", ruSub: "Колонки → дубликаты → сплит 70/15/15; препроцессинг только на train; пересечения 0/0/0", enSub: "Columns → duplicates → 70/15/15 split; train-only preprocessing; overlap 0/0/0", pts: "3" },
  { key: "baselines", nb: "03_baselines", ru: "Задача 3. Базовые модели", en: "Task 3. Classical baselines", ruSub: "Логистическая регрессия и градиентный бустинг, подбор по val PR-AUC", enSub: "Logistic regression and gradient boosting, tuned on val PR-AUC", pts: "1" },
  { key: "mlp", nb: "04_mlp", ru: "Задача 4. MLP на PyTorch", en: "Task 4. MLP in PyTorch", ruSub: "Свой цикл обучения, pos_weight, early stopping, 3+ seeds", enSub: "Own training loop, pos_weight, early stopping, 3+ seeds", pts: "3" },
  { key: "test_metrics", nb: "05_evaluation", ru: "Задача 5. Оценка на тесте", en: "Task 5. Test evaluation", ruSub: "Порог по val, тест один раз, recall по атакам, разбор ошибок", enSub: "Threshold from val, test once, per-attack recall, error analysis", pts: "1" },
  { key: "leakage", nb: "06_leakage", ru: "Задача 6. Эксперимент с утечкой", en: "Task 6. Leakage experiment", ruSub: "Наивный пайплайн против чистого", enSub: "Naive pipeline versus the clean one", pts: "1" },
];

const METRIC_KEYS = ["pr_auc", "f1", "precision", "recall", "fpr", "roc_auc"] as const;

const f4 = (v: number | undefined) => (typeof v === "number" ? v.toFixed(4) : "—");

export function DeepLearningPage({ lang }: { lang: Lang }) {
  const [res, setRes] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    request<Results>("/api/deep-learning/results")
      .then(setRes)
      .catch((err) => setError(err instanceof Error ? err.message : "Error"));
  }, []);

  const done = TASKS.filter((t) => res?.[t.key]).length;
  const metrics = res?.test_metrics?.data ?? [];
  const leak = res?.leakage?.data;

  return (
    <div>
      <PageHead
        title="Deep Learning in Cybersecurity"
        subtitle={tr(lang, "Задание 1: данные без утечек и MLP-детектор вторжений (CIC-IDS2017)", "Assignment 1: leakage-free data preparation and MLP intrusion detection (CIC-IDS2017)")}
      />
      {error && <p className="error">{error}</p>}

      <div className="section" style={{ marginTop: 0 }}>
        <SectionHead title={tr(lang, "О задании", "About")} right={<span className="meta">25 {tr(lang, "баллов", "points")} · {tr(lang, "команда 2 человека", "team of 2")}</span>} />
        <p className="muted" style={{ maxWidth: 720, lineHeight: 1.55 }}>
          {tr(
            lang,
            "Вендор заявляет 99,9% точности на CIC-IDS2017. Мы строим свой бинарный детектор (BENIGN = 0, любая атака = 1), готовим train/val/test без утечек, сравниваем MLP с логистической регрессией и градиентным бустингом по PR-AUC, F1, precision, recall и FPR, и измеряем, насколько утечка завышает результат.",
            "A vendor claims 99.9% accuracy on CIC-IDS2017. We build our own binary detector (BENIGN = 0, any attack = 1), prepare train/val/test without leakage, compare the MLP with logistic regression and gradient boosting by PR-AUC, F1, precision, recall and FPR, and measure how much leakage inflates the result.",
          )}
        </p>
        <p className="faint" style={{ marginTop: 8, fontSize: 12 }}>
          {tr(lang, "Оценка: техническая часть 10, отчёт 5, защита 10 (индивидуально).", "Grading: technical work 10, report 5, defence 10 (individual).")}
        </p>
      </div>

      <div className="section">
        <SectionHead title={tr(lang, "Задачи", "Tasks")} right={<span className="meta">{done} / {TASKS.length} {tr(lang, "есть результаты", "have results")}</span>} />
        <ul className="rows" style={{ padding: 0, margin: 0, listStyle: "none" }}>
          {TASKS.map((t) => {
            const a = res?.[t.key] as Artifact<unknown> | undefined;
            return (
              <li key={t.key} className="r">
                <span style={{ flex: 1 }}>
                  <strong style={{ fontWeight: 500 }}>{tr(lang, t.ru, t.en)}</strong>
                  <div className="muted" style={{ fontSize: 12 }}>{tr(lang, t.ruSub, t.enSub)}</div>
                </span>
                <span className="faint nowrap" style={{ fontSize: 12 }}>{t.nb}.ipynb · {t.pts} {tr(lang, "б.", "pt")}</span>
                <span className={`state ${a ? "ok" : "muted"}`}>
                  {a ? tr(lang, "результаты есть", "results saved") : tr(lang, "нет данных", "no data")}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="section">
        <SectionHead title={tr(lang, "Сравнение моделей на тесте", "Model comparison on the test set")} right={res?.test_metrics && <span className="meta">{res.test_metrics.generated_at}</span>} />
        {metrics.length === 0 ? (
          <Empty text={tr(lang, "Появится после запуска 05_evaluation.ipynb", "Appears after running 05_evaluation.ipynb")} />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{tr(lang, "Модель", "Model")}</th>
                <th className="num">PR-AUC</th>
                <th className="num">F1</th>
                <th className="num">Precision</th>
                <th className="num">Recall</th>
                <th className="num">FPR</th>
                <th className="num">ROC-AUC</th>
                <th className="num">{tr(lang, "Обучение, с", "Train, s")}</th>
                <th className="num">{tr(lang, "Инференс 10k, с", "Infer 10k, s")}</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => (
                <tr key={m.model}>
                  <td>{m.model}</td>
                  {METRIC_KEYS.map((k) => (
                    <td key={k} className="num">{f4(m[k])}</td>
                  ))}
                  <td className="num">{m.train_s?.toFixed(1) ?? "—"}</td>
                  <td className="num">{m.infer_s_per_10k?.toFixed(3) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="section">
        <SectionHead title={tr(lang, "Утечка: наивный и чистый пайплайн", "Leakage: naive vs clean pipeline")} right={res?.leakage && <span className="meta">{res.leakage.generated_at}</span>} />
        {!leak ? (
          <Empty text={tr(lang, "Появится после запуска 06_leakage.ipynb", "Appears after running 06_leakage.ipynb")} />
        ) : (
          <>
            <table className="table">
              <thead>
                <tr>
                  <th>{tr(lang, "Метрика", "Metric")}</th>
                  <th className="num">{tr(lang, "Наивный", "Naive")}</th>
                  <th className="num">{tr(lang, "Чистый", "Clean")}</th>
                  <th className="num">Δ</th>
                </tr>
              </thead>
              <tbody>
                {METRIC_KEYS.map((k) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td className="num">{f4(leak.naive[k])}</td>
                    <td className="num">{f4(leak.clean[k])}</td>
                    <td className="num">{f4(leak.naive[k] - leak.clean[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {leak.test_rows_with_train_copy !== undefined && (
              <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>
                {tr(lang, "Строк теста с точной копией в train:", "Test rows with an exact copy in train:")}{" "}
                <strong style={{ fontWeight: 500 }}>
                  {leak.test_rows_with_train_copy.toLocaleString()}
                  {leak.test_rows_total ? ` / ${leak.test_rows_total.toLocaleString()}` : ""}
                </strong>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
