/** Assignments: results of the course notebooks (routers/deep_learning.py), any role. */
import { get, type CallOptions } from "./client";
import type { DlResults } from "./types";

/** GET /api/deep-learning/results; a null artifact means "not run yet". */
export function getDlResults(opts?: CallOptions): Promise<DlResults> {
  return get<DlResults>("/api/deep-learning/results", undefined, opts);
}
