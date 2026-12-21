/**
 * DL-1: Deep Learning in Cybersecurity, assignment 1. Everything the legacy DeepLearningPage showed (about, six tasks
 * with status, test comparison, leakage table) plus the other saved artifacts (audit, splits, baselines, MLP).
 * One GET /api/deep-learning/results (any role); a null artifact is "not run yet".
 */
import type { ReactNode } from "react";
import { getDlResults } from "../../../api/assignments";
import type { DlResults } from "../../../api/types";
import { useSession } from "../../../app/session";
import { tr } from "../../../lib/format";
import { useResource } from "../../../lib/useResource";
import { DataState, Num, PageHeader, Section, StatusPill } from "../../../ui";
import type { AssignmentPageProps } from "../registry";
import { readArtifact } from "./artifacts";
import { AuditResults } from "./sections/AuditResults";
import { BaselinesResults } from "./sections/BaselinesResults";
import { LeakageResults, TestMetricsResults } from "./sections/EvaluationResults";
import { MlpResults } from "./sections/MlpResults";
import { SplitsResults } from "./sections/SplitsResults";
import { DL1_TASKS, dl1Progress, type Dl1Task } from "./tasks";
import { TaskSection } from "./TaskSection";
import styles from "./Dl1.module.css";

const SECTIONS: Record<Dl1Task["key"], { heading: { ru: string; en: string }; render: (data: unknown) => ReactNode }> = {
  audit: { heading: { ru: "Аудит данных", en: "Data audit" }, render: (d) => <AuditResults data={d} /> },
  splits: { heading: { ru: "Очистка, сплиты и проверка пересечений", en: "Cleaning, splits and the overlap check" }, render: (d) => <SplitsResults data={d} /> },
  baselines: { heading: { ru: "Базовые модели и подбор параметров", en: "Baselines and their tuning" }, render: (d) => <BaselinesResults data={d} /> },
  mlp: { heading: { ru: "MLP: сиды, параметры и время", en: "MLP: seeds, parameters and timings" }, render: (d) => <MlpResults data={d} /> },
  test_metrics: { heading: { ru: "Сравнение моделей на тесте", en: "Model comparison on the test set" }, render: (d) => <TestMetricsResults data={d} /> },
  leakage: { heading: { ru: "Утечка: наивный и чистый пайплайн", en: "Leakage: naive vs clean pipeline" }, render: (d) => <LeakageResults data={d} /> },
};

function TaskList({ results }: { results: DlResults }) {
  const { lang } = useSession();
  const { done, total } = dl1Progress(results);
  return (
    <Section title={tr(lang, "Задачи", "Tasks")} aside={<><Num>{done} / {total}</Num> {tr(lang, "с результатами", "have results")}</>}>
      <ol className={styles.tasks}>
        {DL1_TASKS.map((t) => {
          const saved = readArtifact(results[t.key]) !== null;
          return (
            <li key={t.key} className={styles.task}>
              <span className={styles.taskN}>{t.n}</span>
              <span className={styles.taskBody}>
                <span className={styles.taskTitle}>{tr(lang, t.ru, t.en)}</span>
                <span className={styles.taskSub}>{tr(lang, t.ruSub, t.enSub)}</span>
              </span>
              <span className={styles.taskMeta}>
                {t.notebook}.ipynb · {t.points} {tr(lang, "б.", "pt")}
              </span>
              {saved ? (
                <StatusPill tone="ok">{tr(lang, "результаты есть", "results saved")}</StatusPill>
              ) : (
                <StatusPill>{tr(lang, "ещё не запускали", "not run yet")}</StatusPill>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

export function Dl1Page({ assignment }: AssignmentPageProps) {
  const { lang, can } = useSession();
  const allowed = can("assignments.read");
  const results = useResource((signal) => getDlResults({ signal }), [], allowed);

  return (
    <>
      <PageHeader
        back={{ to: "/assignments", label: tr(lang, "Все задания", "All assignments") }}
        title={assignment.course}
        subtitle={tr(lang, assignment.title.ru, assignment.title.en)}
        meta={`${assignment.code} · CIC-IDS2017 · 25 ${tr(lang, "баллов", "points")} · ${tr(lang, "команда из 2 человек", "team of 2")}`}
      />

      <Section title={tr(lang, "О задании", "About")}>
        <div className={styles.about}>
          <p>
            {tr(
              lang,
              "Вендор заявляет 99,9% точности на CIC-IDS2017. Мы строим свой бинарный детектор (BENIGN = 0, любая атака = 1), готовим train/val/test без утечек, сравниваем MLP с логистической регрессией и градиентным бустингом по PR-AUC, F1, precision, recall и FPR, и измеряем, насколько утечка завышает результат.",
              "A vendor claims 99.9% accuracy on CIC-IDS2017. We build our own binary detector (BENIGN = 0, any attack = 1), prepare train/val/test without leakage, compare the MLP with logistic regression and gradient boosting by PR-AUC, F1, precision, recall and FPR, and measure how much leakage inflates the result.",
            )}
          </p>
          <p className={styles.grading}>
            {tr(lang, "Оценка: техническая часть 10, отчёт 5, защита 10 (индивидуально)", "Grading: technical work 10, report 5, defence 10 (individual)")}
          </p>
        </div>
      </Section>

      {allowed && (
        <div className={styles.results}>
          <DataState resource={results} loadingLabel={tr(lang, "Загружаем результаты ноутбуков…", "Loading notebook results…")}>
            {(data) => (
              <>
                <TaskList results={data} />
                {DL1_TASKS.map((t) => {
                  const s = SECTIONS[t.key];
                  return (
                    <TaskSection key={t.key} task={t} heading={s.heading} artifact={data[t.key]}>
                      {s.render}
                    </TaskSection>
                  );
                })}
              </>
            )}
          </DataState>
        </div>
      )}
    </>
  );
}
