/**
 * The two JSON files of assignment 2 (`Deep Learning/assignment2/artifacts/part1.json`, `part2.json`).
 * Every field is optional for the page: a missing or odd value never throws.
 */
import type { Dl2Results } from "../../../api/types";
import { isObj, metricKey } from "../dl1/artifacts";
import type { Progress } from "../dl1/tasks";

export type ModelRow = { model: string; metrics: Record<string, number> };

export function numberAt(v: unknown, ...path: string[]): number | undefined {
  let cur = v;
  for (const key of path) cur = isObj(cur) ? cur[key] : undefined;
  return typeof cur === "number" && Number.isFinite(cur) ? cur : undefined;
}

/** `{name: {"PR-AUC": n, ...}}` as rows with normalised metric keys (pr_auc, f1, ...). */
export function modelRows(v: unknown): ModelRow[] {
  if (!isObj(v)) return [];
  return Object.entries(v).flatMap(([model, m]) => {
    if (!isObj(m)) return [];
    const metrics: Record<string, number> = {};
    for (const [k, x] of Object.entries(m)) if (typeof x === "number") metrics[metricKey(k)] = x;
    return [{ model, metrics }];
  });
}

export function dl2Progress(results: Partial<Dl2Results> | null | undefined): Progress {
  const done = [results?.part1, results?.part2].filter(isObj).length;
  return { done, total: 2 };
}
