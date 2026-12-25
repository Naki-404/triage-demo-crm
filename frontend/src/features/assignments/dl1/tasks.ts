/** The six tasks of DL-1, the artifact each one saves, and the progress the assignments index shows. */
import type { DlArtifactName, DlResults } from "../../../api/types";
import { readArtifact } from "./artifacts";

export type Dl1Task = {
  key: DlArtifactName;
  n: number;
  notebook: string;
  points: number;
  ru: string;
  en: string;
  ruSub: string;
  enSub: string;
};

export const DL1_TASKS: readonly Dl1Task[] = [
  { key: "audit", n: 1, notebook: "01_audit", points: 1, ru: "Аудит данных", en: "Data audit",
    ruSub: "Дубликаты, конфликты меток, NaN и Inf, константные колонки", enSub: "Duplicates, label conflicts, NaN and Inf, constant columns" },
  { key: "splits", n: 2, notebook: "02_cleaning_splits", points: 3, ru: "Очистка и сплиты", en: "Cleaning and splits",
    ruSub: "Колонки, затем дубликаты, затем сплит 70/15/15; препроцессинг только на train; пересечений 0",
    enSub: "Columns, then duplicates, then a 70/15/15 split; train-only preprocessing; zero overlap" },
  { key: "baselines", n: 3, notebook: "03_baselines", points: 1, ru: "Базовые модели", en: "Classical baselines",
    ruSub: "Логистическая регрессия и градиентный бустинг, подбор по val PR-AUC", enSub: "Logistic regression and gradient boosting, tuned on val PR-AUC" },
  { key: "mlp", n: 4, notebook: "04_mlp", points: 3, ru: "MLP на PyTorch", en: "MLP in PyTorch",
    ruSub: "Свой цикл обучения, pos_weight, early stopping, 3 и более сидов", enSub: "Own training loop, pos_weight, early stopping, 3 or more seeds" },
  { key: "test_metrics", n: 5, notebook: "05_evaluation", points: 1, ru: "Оценка на тесте", en: "Test evaluation",
    ruSub: "Порог по val, тест один раз, recall по атакам, разбор ошибок", enSub: "Threshold from val, test once, per-attack recall, error analysis" },
  { key: "leakage", n: 6, notebook: "06_leakage", points: 1, ru: "Эксперимент с утечкой", en: "Leakage experiment",
    ruSub: "Наивный пайплайн против чистого", enSub: "Naive pipeline versus the clean one" },
];

export type Progress = { done: number; total: number };

/** How many tasks have a saved artifact. */
export function dl1Progress(results: Partial<DlResults> | null | undefined): Progress {
  const done = DL1_TASKS.filter((t) => readArtifact(results?.[t.key]) !== null).length;
  return { done, total: DL1_TASKS.length };
}
