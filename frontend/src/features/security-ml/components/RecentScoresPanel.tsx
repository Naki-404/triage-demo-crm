import { useEffect, useRef, useState } from "react";
import type { ApiError } from "../../../api/client";
import { ML_BOUNDS, scoreRecent } from "../../../api/ml";
import type { RecentScoresResult, ScoredRequest } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { useResource } from "../../../lib/useResource";
import { Button, DataState, Field, IconRetry, LabSurface, Select, StatusPill } from "../../../ui";
import { bandLabel, byAnomaly, bytesText, hourText, msText, roleLabel, scoreText, timeText } from "../mlLabels";
import styles from "../SecurityMl.module.css";
import { FeatureBars } from "./FeatureBars";
import { MlFailure } from "./MlFailure";

export const LIMIT_OPTIONS: readonly number[] = [10, 25, ML_BOUNDS.recentLimit.default, 100, 250, ML_BOUNDS.recentLimit.max];

/**
 * POST /api/ml/score/recent (admin): the latest buffered requests of the CRM, scored, most anomalous first.
 * One call on open and one per limit change or "Score again"; no timers.
 */
export function RecentScoresPanel({ onFailure }: { onFailure: (error: ApiError) => void }) {
  const t = useT();
  const { can } = useSession();
  const allowed = can("ml.score");
  const [limit, setLimit] = useState<number>(ML_BOUNDS.recentLimit.default);
  const recent = useResource((signal) => scoreRecent({ limit }, { signal }), [limit], allowed);
  const failure = recent.status === "error" ? recent.error : null;

  // Report each failure once, even if the parent hands over a new callback.
  const reported = useRef<ApiError | null>(null);
  useEffect(() => {
    if (failure && reported.current !== failure) {
      reported.current = failure;
      onFailure(failure);
    }
  }, [failure, onFailure]);

  if (!allowed) return null;
  const data = recent.data;
  const meta = data
    ? `${data.items.length} / ${data.buffer_size} · ${msText(data.latency_ms)}`
    : undefined;

  return (
    <LabSurface
      title={t("Последние запросы CRM", "Latest CRM requests")}
      meta={meta}
      note={t(
        "Запросы из буфера в памяти, оценённые моделью; сначала самые необычные. ID запроса совпадает с trace.id в журнале ECS.",
        "Requests from the in-memory buffer, scored by the model; the most unusual first. The request id matches trace.id in the ECS log.",
      )}
    >
      <div className={styles.stack}>
        <div className={styles.toolbar}>
          <Field label={t("Сколько последних", "How many latest")}>
            {(p) => (
              <Select {...p} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                {LIMIT_OPTIONS.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </Select>
            )}
          </Field>
          <Button onClick={recent.reload} busy={recent.status === "loading"}>
            <IconRetry />
            {t("Оценить заново", "Score again")}
          </Button>
        </div>

        {failure ? (
          <MlFailure error={failure} onRetry={recent.reload} />
        ) : (
          <DataState
            resource={recent}
            loadingLabel={t("Модель оценивает запросы", "The model is scoring requests")}
            isEmpty={(d) => d.items.length === 0}
            empty={t(
              "Буфер пуст: с момента запуска сервера CRM ещё не обработала запросов, которые он записывает.",
              "The buffer is empty: the CRM has not handled any recorded request since the server started.",
            )}
          >
            {(d) => <RecentTable data={d} />}
          </DataState>
        )}
      </div>
    </LabSurface>
  );
}

function RecentTable({ data }: { data: RecentScoresResult }) {
  const t = useT();
  const { lang } = useSession();
  const rows = byAnomaly(data.items);
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption>
          {t("Модель", "Model")} {data.model_id} {data.model_version} · {t("время оценки", "scoring time")} {msText(data.latency_ms)}
        </caption>
        <thead>
          <tr>
            <th scope="col" className={styles.num}>{t("Оценка", "Score")}</th>
            <th scope="col">{t("Уровень", "Band")}</th>
            <th scope="col">{t("Запрос", "Request")}</th>
            <th scope="col">{t("Главные признаки", "Top features")}</th>
            <th scope="col">{t("Время и ID", "Time and ID")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <RecentRow key={row.request_id ?? `${row.at}-${i}`} row={row} lang={lang} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecentRow({ row, lang }: { row: ScoredRequest; lang: "ru" | "en" }) {
  const t = useT();
  const band = bandLabel(row.band);
  const f = row.features;
  const role = roleLabel(f.role);
  return (
    <tr>
      <td className={`${styles.num} ${styles.score}`}>{scoreText(row.score)}</td>
      <td><StatusPill tone={band.tone}>{t(band.ru, band.en)}</StatusPill></td>
      <td>
        <span className={styles.route}>
          <span className={styles.method}>{f.method}</span>
          {f.route}
        </span>
        <span className={styles.context}>
          {f.status} · {msText(f.latency_ms)} · {bytesText(f.response_bytes)} · {t(role.ru, role.en)} · {hourText(f.hour, lang)}
        </span>
      </td>
      <td>
        <FeatureBars items={row.top_features} label={t("Главные признаки", "Top features")} />
      </td>
      <td>
        <time dateTime={row.at}>{timeText(row.at, lang)}</time>
        <code className={styles.requestId}>{row.request_id ?? "—"}</code>
      </td>
    </tr>
  );
}
