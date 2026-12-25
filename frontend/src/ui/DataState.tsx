import type { ReactNode } from "react";
import type { ApiError } from "../api/client";
import type { Resource } from "../lib/useResource";
import { Button } from "./Button";
import styles from "./DataState.module.css";
import { IconRetry } from "./icons";
import { useUiText } from "./uiText";

/** An API error in words, with the request id to quote to support; role="alert". */
export function ErrorNotice({ error, title, onRetry }: { error: ApiError; title?: ReactNode; onRetry?: () => void }) {
  const text = useUiText();
  return (
    <div className={styles.error} role="alert">
      <p className={styles.errorTitle}>
        {title ?? text.error}
        {error.status > 0 && <span className={styles.status}> · HTTP {error.status}</span>}
      </p>
      <p className={styles.detail}>{error.detail}</p>
      {error.requestId && (
        <p className={styles.request}>
          {text.requestId}: <code>{error.requestId}</code>
        </p>
      )}
      {onRetry && (
        <Button size="sm" onClick={onRetry} className={styles.retry}>
          <IconRetry />
          {text.retry}
        </Button>
      )}
    </div>
  );
}

export type DataStateProps<T> = {
  resource: Resource<T> & { reload?: () => void };
  children: (data: T) => ReactNode;
  /** When true for the loaded data, `empty` is shown instead of children. */
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  loadingLabel?: string;
};

/** Loading, error (with request id and retry), empty, or the data; stale data stays visible during a reload. */
export function DataState<T>({ resource, children, isEmpty, empty, loadingLabel }: DataStateProps<T>) {
  const text = useUiText();
  if (resource.status === "idle") return null;
  if (resource.status === "error") return <ErrorNotice error={resource.error} onRetry={resource.reload} />;
  if (resource.data === undefined) {
    return (
      <p className={styles.loading} role="status">
        {loadingLabel ?? text.loading}
      </p>
    );
  }
  const data = resource.data;
  const body = isEmpty?.(data) ? <p className={styles.empty}>{empty ?? text.empty}</p> : children(data);
  return (
    <div aria-busy={resource.status === "loading" || undefined} className={resource.status === "loading" ? styles.stale : undefined}>
      {body}
    </div>
  );
}
