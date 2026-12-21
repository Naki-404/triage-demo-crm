import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { isAbort, type ApiError } from "../../../api/client";
import { ML_BOUNDS, scoreRequest } from "../../../api/ml";
import type { MlRole, RequestFeatures, ScoreResult } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, Field, Input, LabSurface, Select, StatusPill } from "../../../ui";
import {
  checkDraft,
  fieldOfLoc,
  firstErrorField,
  PRESETS,
  ROUTE_SUGGESTIONS,
  type FeatureDraft,
  type FeatureField,
  type FieldErrors,
} from "../featureForm";
import { bandLabel, hourText, msText, roleLabel, scoreText } from "../mlLabels";
import styles from "../SecurityMl.module.css";
import { FeatureBars } from "./FeatureBars";
import { MlFailure } from "./MlFailure";

type Run =
  | { state: "idle" }
  | { state: "busy" }
  | { state: "ok"; result: ScoreResult }
  | { state: "error"; error: ApiError };

type Control = HTMLInputElement | HTMLSelectElement;

const HOURS = Array.from({ length: ML_BOUNDS.hour.max + 1 }, (_, h) => h);

/**
 * POST /api/ml/score (admin): one RequestFeatures vector. The form checks the contract bounds first, so a 422
 * only comes back if the client and the backend drift apart; then the server's field errors are shown.
 */
export function ScorePlayground({ onFailure }: { onFailure: (error: ApiError) => void }) {
  const t = useT();
  const { can, lang } = useSession();
  const [draft, setDraft] = useState<FeatureDraft>({ ...PRESETS.typical });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [run, setRun] = useState<Run>({ state: "idle" });
  const controls = useRef<Partial<Record<FeatureField, Control | null>>>({});
  const inflight = useRef<AbortController | null>(null);
  const listId = useId();

  useEffect(() => () => inflight.current?.abort(), []);

  if (!can("ml.score")) return null;

  const bind = (field: FeatureField) => (el: Control | null) => {
    controls.current[field] = el;
  };

  function change<K extends keyof FeatureDraft>(field: K, value: FeatureDraft[K]) {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => {
      if (!e[field]) return e;
      const next = { ...e };
      delete next[field];
      return next;
    });
  }

  function focusFirst(errs: FieldErrors) {
    const first = firstErrorField(errs);
    if (first) controls.current[first]?.focus();
  }

  function send(features: RequestFeatures) {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    setRun({ state: "busy" });
    scoreRequest(features, { signal: ctrl.signal }).then(
      (result) => {
        if (!ctrl.signal.aborted) setRun({ state: "ok", result });
      },
      (err: unknown) => {
        if (ctrl.signal.aborted || isAbort(err)) return;
        const error = toApiError(err);
        setRun({ state: "error", error });
        const serverErrors: FieldErrors = {};
        for (const issue of error.issues) {
          const field = fieldOfLoc(issue.loc);
          if (field && !serverErrors[field]) serverErrors[field] = { ru: issue.msg, en: issue.msg };
        }
        if (Object.keys(serverErrors).length) {
          setErrors(serverErrors);
          focusFirst(serverErrors);
        }
        onFailure(error);
      },
    );
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const checked = checkDraft(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      focusFirst(checked.errors);
      return;
    }
    setErrors({});
    send(checked.value);
  }

  function preset(name: keyof typeof PRESETS) {
    setDraft({ ...PRESETS[name] });
    setErrors({});
  }

  const err = (field: FeatureField) => {
    const e = errors[field];
    return e ? t(e.ru, e.en) : undefined;
  };

  const announce =
    run.state === "busy"
      ? t("Оцениваем", "Scoring")
      : run.state === "ok"
        ? `${t("Оценка", "Score")} ${scoreText(run.result.score)}, ${t(bandLabel(run.result.band).ru, bandLabel(run.result.band).en)}`
        : "";

  return (
    <LabSurface
      title={t("Оценить один запрос", "Score one request")}
      note={t(
        "Опишите запрос признаками, как их записывает CRM, и посмотрите, что скажет модель. Границы полей те же, что у контракта на сервере.",
        "Describe a request with the features the CRM records and see what the model says. Field limits are the same as the server contract.",
      )}
    >
      <div className={styles.stack}>
        <form className={styles.form} onSubmit={onSubmit} noValidate aria-label={t("Признаки запроса", "Request features")}>
          <div className={styles.grid}>
            <Field label={t("Метод", "Method")} error={err("method")} required>
              {(p) => (
                <Select {...p} ref={bind("method")} value={draft.method}
                  onChange={(e) => change("method", e.target.value as FeatureDraft["method"])}>
                  {ML_BOUNDS.methods.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              )}
            </Field>
            <Field
              className={styles.wide}
              label={t("Шаблон маршрута", "Route template")}
              hint={t("Например /api/customers/{client_id}; без id, запроса и пробелов. <unmatched>, если маршрут не найден", "E.g. /api/customers/{client_id}; no ids, query or spaces. <unmatched> when no route matched")}
              error={err("route")}
              required
            >
              {(p) => (
                <Input {...p} ref={bind("route")} value={draft.route} list={listId} maxLength={ML_BOUNDS.routeMaxLength}
                  spellCheck={false} autoComplete="off" onChange={(e) => change("route", e.target.value)} />
              )}
            </Field>
            <Field label={t("Статус HTTP", "HTTP status")} hint="100–599" error={err("status")} required>
              {(p) => (
                <Input {...p} ref={bind("status")} inputMode="numeric" value={draft.status}
                  onChange={(e) => change("status", e.target.value)} />
              )}
            </Field>
            <Field label={t("Задержка, мс", "Latency, ms")} hint="0–3 600 000" error={err("latency_ms")} required>
              {(p) => (
                <Input {...p} ref={bind("latency_ms")} inputMode="decimal" value={draft.latency_ms}
                  onChange={(e) => change("latency_ms", e.target.value)} />
              )}
            </Field>
            <Field label={t("Размер ответа, байт", "Response size, bytes")} hint={t("0–10 ГиБ", "0–10 GiB")} error={err("response_bytes")} required>
              {(p) => (
                <Input {...p} ref={bind("response_bytes")} inputMode="numeric" value={draft.response_bytes}
                  onChange={(e) => change("response_bytes", e.target.value)} />
              )}
            </Field>
            <Field label={t("Роль", "Role")} error={err("role")} required>
              {(p) => (
                <Select {...p} ref={bind("role")} value={draft.role}
                  onChange={(e) => change("role", e.target.value as MlRole)}>
                  {ML_BOUNDS.roles.map((r) => {
                    const l = roleLabel(r);
                    return <option key={r} value={r}>{r} · {t(l.ru, l.en)}</option>;
                  })}
                </Select>
              )}
            </Field>
            <Field label={t("Час (UTC)", "Hour (UTC)")} error={err("hour")} required>
              {(p) => (
                <Select {...p} ref={bind("hour")} value={draft.hour} onChange={(e) => change("hour", e.target.value)}>
                  {HOURS.map((h) => <option key={h} value={String(h)}>{hourText(h, lang)}</option>)}
                </Select>
              )}
            </Field>
          </div>
          <datalist id={listId}>
            {ROUTE_SUGGESTIONS.map((r) => <option key={r} value={r} />)}
          </datalist>

          <div className={styles.actions}>
            <Button type="submit" variant="primary" busy={run.state === "busy"}>
              {t("Оценить", "Score")}
            </Button>
            <div className={styles.presets} role="group" aria-label={t("Заполнить примером", "Fill with an example")}>
              <span aria-hidden="true">{t("Пример:", "Example:")}</span>
              <Button size="sm" variant="quiet" onClick={() => preset("typical")}>{t("обычный запрос", "typical request")}</Button>
              <Button size="sm" variant="quiet" onClick={() => preset("suspicious")}>{t("подозрительный", "suspicious")}</Button>
            </div>
          </div>
        </form>

        <p role="status" className="q-sr-only">{announce}</p>

        {run.state === "error" && <MlFailure error={run.error} />}
        {run.state === "ok" && <ScoreView result={run.result} />}
      </div>
    </LabSurface>
  );
}

function ScoreView({ result }: { result: ScoreResult }) {
  const t = useT();
  const band = bandLabel(result.band);
  return (
    <div className={styles.result}>
      <div className={styles.figure}>
        <span className={styles.resultMeta}>{t("Оценка 0..1", "Score 0..1")}</span>
        <span className={styles.big}>{scoreText(result.score)}</span>
        <StatusPill tone={band.tone}>{t(band.ru, band.en)}</StatusPill>
      </div>
      <div className={styles.figure}>
        <span className={styles.resultMeta}>{t("Доля отклонения по признакам", "Share of the deviation by feature")}</span>
        <FeatureBars items={result.top_features} label={t("Главные признаки", "Top features")} />
        <span className={styles.resultMeta}>
          {result.model_id} {result.model_version} · {msText(result.latency_ms)}
        </span>
      </div>
    </div>
  );
}
