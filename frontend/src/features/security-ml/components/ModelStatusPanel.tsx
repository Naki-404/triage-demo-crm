import type { MlStatus } from "../../../api/types";
import { useT } from "../../../app/session";
import type { ResourceHandle } from "../../../lib/useResource";
import { Button, DataState, IconRetry, LabLine, LabSurface, StatusPill } from "../../../ui";
import { failureInfo, featureLabel, parseLoadError, percent } from "../mlLabels";
import styles from "../SecurityMl.module.css";

/** GET /api/ml/status for every role. A broken model is a normal state on this stand, so it is shown in full. */
export function ModelStatusPanel({ status }: { status: ResourceHandle<MlStatus> }) {
  const t = useT();
  const data = status.data;
  const meta = data ? `${data.model_id ?? "—"} ${data.version ?? ""}`.trim() : undefined;
  return (
    <LabSurface title={t("Модель", "Model")} meta={meta}>
      <div className={styles.stack}>
        <div className={styles.toolbar}>
          <Button size="sm" onClick={status.reload} busy={status.status === "loading"}>
            <IconRetry />
            {t("Обновить состояние", "Refresh status")}
          </Button>
        </div>
        <DataState resource={status} loadingLabel={t("Читаем состояние модели", "Reading model status")}>
          {(s) => <StatusBody s={s} />}
        </DataState>
      </div>
    </LabSurface>
  );
}

function StatusBody({ s }: { s: MlStatus }) {
  const t = useT();
  const fill = s.buffer_capacity > 0 ? s.buffer_size / s.buffer_capacity : 0;
  const broken = s.load_error ? parseLoadError(s.load_error) : null;
  const brokenInfo = broken?.kind ? failureInfo(broken.kind) : null;
  return (
    <>
      <div className={styles.stateLine}>
        {s.loaded ? (
          <StatusPill tone="ok">{t("Загружена", "Loaded")}</StatusPill>
        ) : (
          <StatusPill tone="danger">{t("Не загружена", "Not loaded")}</StatusPill>
        )}
        {s.loaded ? (
          <LabLine tone="ok">[ok] {t("модель готова к оценке", "model ready to score")}</LabLine>
        ) : (
          <LabLine tone="danger">
            [{broken?.kind ?? "error"}] {brokenInfo ? t(brokenInfo.title.ru, brokenInfo.title.en) : t("модель не загрузилась", "model failed to load")}
          </LabLine>
        )}
      </div>

      {!s.loaded && (
        <>
          {brokenInfo && <p className={styles.meaning}>{t(brokenInfo.meaning.ru, brokenInfo.meaning.en)}</p>}
          {s.load_error && (
            <pre className={styles.errorText}>{s.load_error}</pre>
          )}
          {brokenInfo?.action && (
            <p className={styles.meaning}>
              {t("Каждый запрос состояния пишет предупреждение", "Every status request logs a warning")} <code>{brokenInfo.action}</code>
              {t("; оценка отвечает ошибкой.", "; scoring answers with an error.")}
            </p>
          )}
        </>
      )}

      <dl className={styles.facts}>
        <dt>model_id</dt>
        <dd><code>{s.model_id ?? "—"}</code></dd>
        <dt>version</dt>
        <dd><code>{s.version ?? "—"}</code></dd>
        <dt>feature_version</dt>
        <dd><code>{s.feature_version}</code></dd>
        <dt>{t("Буфер запросов", "Request buffer")}</dt>
        <dd>
          <div className={styles.fill}>
            <span>
              {s.buffer_size.toLocaleString("ru-RU")} / {s.buffer_capacity.toLocaleString("ru-RU")} ({percent(fill)}%)
            </span>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.bar} style={{ width: `${percent(fill)}%` }} />
            </span>
          </div>
        </dd>
        <dt>timeout_ms</dt>
        <dd>{s.timeout_ms.toLocaleString("ru-RU")}</dd>
        <dt>max_concurrency</dt>
        <dd>{s.max_concurrency}</dd>
      </dl>

      <div>
        <LabLine tone="dim">
          {t("Признаки", "Features")} ({s.features.length}), {t("в порядке вектора", "in vector order")}
        </LabLine>
        <ol className={styles.features}>
          {s.features.map((name, i) => {
            const label = featureLabel(name);
            return (
              <li key={name}>
                <span className={styles.index} aria-hidden="true">{i + 1}</span>
                <span>
                  <code className={styles.featureName}>{name}</code>
                  <span className={styles.featureMeaning}>{t(label.ru, label.en)}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}
