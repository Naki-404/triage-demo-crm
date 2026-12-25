import type { ApiError } from "../../../api/client";
import { useT } from "../../../app/session";
import { Button, IconRetry } from "../../../ui";
import { classifyMlError, issueField } from "../mlLabels";
import styles from "../SecurityMl.module.css";

/**
 * A failed ML call in the lab register: status and what it means, the server's words, the ECS action and the
 * request id to find the log line, and the field errors of a 422. role="alert" so it is read out when it appears.
 */
export function MlFailure({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const t = useT();
  const info = classifyMlError(error);
  // the shared client already split a 422 {message, errors} into detail and issues
  const issues = error.status === 422 ? error.issues : [];
  const serverText = error.detail;
  return (
    <div className={styles.failure} role="alert">
      <p className={styles.failureTitle}>
        <span className={styles.failureCode}>{error.status > 0 ? `HTTP ${error.status}` : t("нет ответа", "no answer")}</span>
        {t(info.title.ru, info.title.en)}
      </p>
      <p className={styles.meaning}>{t(info.meaning.ru, info.meaning.en)}</p>
      {issues.length > 0 && (
        <ul className={styles.issues} aria-label={t("Ошибки по полям", "Field errors")}>
          {issues.map((issue, i) => (
            <li key={`${issueField(issue.loc)}-${i}`}>
              <code>{issueField(issue.loc)}</code>: {issue.msg}
              {issue.type ? <span className={styles.method}> ({issue.type})</span> : null}
            </li>
          ))}
        </ul>
      )}
      <p className={styles.failureFacts}>
        {serverText && (
          <span>
            {t("Ответ сервера", "Server said")}: <code>{serverText}</code>
          </span>
        )}
        {info.action && (
          <span>
            {t("Событие ECS", "ECS event")}: <code>{info.action}</code>
          </span>
        )}
        <span>
          {t("ID запроса", "Request ID")}: <code>{error.requestId ?? "—"}</code>
        </span>
      </p>
      {onRetry && info.retryable && (
        <Button size="sm" onClick={onRetry} className={styles.retry}>
          <IconRetry />
          {t("Повторить", "Retry")}
        </Button>
      )}
    </div>
  );
}
