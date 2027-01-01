/**
 * results.json of the midterm notebook (`Deep Learning/midterm/results/results.json`). The page shows what it
 * recognises: a missing or odd field is a dash or an empty table, never an exception.
 */
import { tr, type Lang } from "../../../lib/format";
import { isObj } from "../dl1/artifacts";
import type { Progress } from "../dl1/tasks";

export type Row = Record<string, string | number>;

/** A list of flat records under `key`; values other than text and finite numbers are dropped. */
export function rowsAt(data: unknown, key: string): Row[] {
  const list = isObj(data) ? data[key] : undefined;
  if (!Array.isArray(list)) return [];
  return list.filter(isObj).map((record) => {
    const row: Row = {};
    for (const [k, v] of Object.entries(record)) if (typeof v === "string" || (typeof v === "number" && Number.isFinite(v))) row[k] = v;
    return row;
  });
}

export const numberIn = (row: Row, key: string): number | undefined => (typeof row[key] === "number" ? row[key] : undefined);

export function mean(values: readonly (number | undefined)[]): number | undefined {
  const known = values.filter((v): v is number => v !== undefined);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : undefined;
}

/** Names the notebook writes in English. An unknown one is shown as it is. */
const RUSSIAN: Record<string, string> = {
  "URL starts with https://www.": "Адрес начинается с https://www.",
  "URL has a path after the host name": "После имени сайта есть путь",
  "ready-made feature URLSimilarityIndex is 100": "Готовый признак URLSimilarityIndex равен 100",
  "1. Keep only the URL and the label": "1. Оставить только URL и метку",
  "2. Drop rows with a missing URL or label": "2. Убрать строки без URL или метки",
  "3. Drop repeated URLs": "3. Убрать повторы URL",
  "4. Reduce URLs to host names, drop host names that have both labels": "4. Оставить от URL имя сайта, убрать имена с обеими метками",
  "5. Drop repeated host names": "5. Убрать повторы имён сайтов",
  "train and validation": "train и validation",
  "train and test": "train и test",
  "validation and test": "validation и test",
  "TF-IDF + logistic regression": "TF-IDF + логистическая регрессия",
  "raw URLs, random split": "исходные URL, случайное деление",
  "full URLs after cleaning, random split": "полные URL после очистки, случайное деление",
  "host names, random split": "имена сайтов, случайное деление",
  "host names, split by domain (ours)": "имена сайтов, деление по доменам (наше)",
  "random split": "Случайное деление",
  "split by domain": "Деление по доменам",
};

export function label(lang: Lang, name: string | number | undefined): string {
  const text = String(name ?? "—");
  return tr(lang, RUSSIAN[text] ?? text, text);
}

/** Steps 2, 3 and 5 of the midterm have numbers of their own. */
export function midtermProgress(results: unknown): Progress {
  return { done: ["split", "baselines", "audit"].filter((key) => rowsAt(results, key).length > 0).length, total: 3 };
}
