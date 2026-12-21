import { useCallback, useEffect, useState, type DependencyList } from "react";
import { ApiError, isAbort } from "../api/client";

/** State of one remote read. `loading` keeps the previous data while a reload runs. */
export type Resource<T> =
  | { status: "idle"; data?: undefined }
  | { status: "loading"; data?: T }
  | { status: "ok"; data: T }
  | { status: "error"; error: ApiError; data?: T };

export type ResourceHandle<T> = Resource<T> & { reload: () => void };

/** Any thrown value as an ApiError, so the UI always has a detail and maybe a request id. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  return new ApiError(0, err instanceof Error ? err.message : String(err));
}

/**
 * Runs `load` on mount and whenever `deps` change, aborting the previous call; `reload()` runs it again.
 * One request per change and no timers: the stand must not see polling noise.
 * Pass `enabled: false` to skip the call entirely (e.g. a role that may not make it).
 */
export function useResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  enabled = true,
): ResourceHandle<T> {
  const [state, setState] = useState<Resource<T>>(enabled ? { status: "loading" } : { status: "idle" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setState({ status: "idle" });
      return;
    }
    const ctrl = new AbortController();
    setState((prev) => ({ status: "loading", data: prev.data }));
    load(ctrl.signal).then(
      (data) => {
        if (!ctrl.signal.aborted) setState({ status: "ok", data });
      },
      (err: unknown) => {
        if (ctrl.signal.aborted || isAbort(err)) return;
        setState((prev) => ({ status: "error", error: toApiError(err), data: prev.data }));
      },
    );
    return () => ctrl.abort();
    // `load` is usually an inline closure, so it is not a dependency: the caller lists what it reads in `deps`.
  }, [...deps, tick, enabled]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}
