/** Assignments: results of the course notebooks (routers/deep_learning.py), any role. */
import { get, type CallOptions } from "./client";
import type { Dl2Models, Dl2Results, DlResults } from "./types";

/** GET /api/deep-learning/results; a null artifact means "not run yet". */
export function getDlResults(opts?: CallOptions): Promise<DlResults> {
  return get<DlResults>("/api/deep-learning/results", undefined, opts);
}

/** GET /api/deep-learning/assignment-2: the two JSON files of assignment 2; null means "not run yet". */
export function getDl2Results(opts?: CallOptions): Promise<Dl2Results> {
  return get<Dl2Results>("/api/deep-learning/assignment-2", undefined, opts);
}

/** GET /api/deep-learning/assignment-2/models: weights of the two networks; null until they are exported. */
export function getDl2Models(opts?: CallOptions): Promise<Dl2Models> {
  return get<Dl2Models>("/api/deep-learning/assignment-2/models", undefined, opts);
}
