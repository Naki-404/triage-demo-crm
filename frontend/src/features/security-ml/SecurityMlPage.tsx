/**
 * /security-ml (Lab): anomaly scores of the CRM's own requests.
 * Every role: GET /api/ml/status. Admin only: POST /api/ml/score/recent and POST /api/ml/score.
 * Failures of the model are a normal state on this stand (CSIP reads them), so they are shown in full.
 */
import { useCallback } from "react";
import type { ApiError } from "../../api/client";
import { getMlStatus } from "../../api/ml";
import { useSession, useT } from "../../app/session";
import { useResource } from "../../lib/useResource";
import { PageHeader } from "../../ui";
import { ModelStatusPanel } from "./components/ModelStatusPanel";
import { RecentScoresPanel } from "./components/RecentScoresPanel";
import { ScorePlayground } from "./components/ScorePlayground";
import { classifyMlError } from "./mlLabels";
import styles from "./SecurityMl.module.css";

export function SecurityMlPage() {
  const t = useT();
  const { can } = useSession();
  const status = useResource((signal) => getMlStatus({ signal }), [], can("ml.status"));
  const shownLoaded = status.data?.loaded === true;
  const reloadStatus = status.reload;

  // A scoring call found the model broken while the panel still says "loaded": read the status once more.
  const onScoringFailure = useCallback(
    (error: ApiError) => {
      const kind = classifyMlError(error).kind;
      if (shownLoaded && (kind === "model_unavailable" || kind === "schema_mismatch")) reloadStatus();
    },
    [shownLoaded, reloadStatus],
  );

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("Безопасность и ML", "Security and ML")}
        subtitle={t("Насколько необычен каждый запрос к самой CRM", "How unusual each request to the CRM itself is")}
      />

      <p className={styles.about}>
        {t(
          "Модель смотрит на каждый завершённый запрос CRM: метод, шаблон маршрута, статус, задержку, размер ответа, роль и час по UTC, без путей с id, тел запросов и личных данных. Оценка от 0 до 1 показывает, насколько запрос отличается от спокойного рабочего дня; это не вердикт об атаке. Сейчас работает базовая линия, у которой средние, масштабы и веса заданы вручную ",
          "The model looks at every finished request of the CRM: method, route template, status, latency, response size, role and hour in UTC, with no ids in paths, no bodies and no personal data. The score from 0 to 1 shows how far a request is from a quiet working day; it is not a verdict of attack. What runs now is a baseline whose means, scales and weights were set by hand ",
        )}
        <code>trained: false</code>
        {t(
          "; её заменит модель, обученная локально, с тем же контрактом признаков.",
          "; a locally trained model with the same feature contract will replace it.",
        )}
      </p>

      <ModelStatusPanel status={status} />

      {can("ml.score") ? (
        <>
          <RecentScoresPanel onFailure={onScoringFailure} />
          <ScorePlayground onFailure={onScoringFailure} />
        </>
      ) : (
        <p className={styles.adminNote}>
          {t(
            "Оценка запросов и проверка своего вектора доступны администратору.",
            "Scoring requests and trying a vector of your own are available to admins.",
          )}
        </p>
      )}
    </div>
  );
}
