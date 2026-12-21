/**
 * /stand (admin, only when /api/stand/public reports stand_ui): the CSIP lab control.
 * Ported 1:1 in behaviour from the legacy pages/StandPage.tsx: the same calls with the same bodies
 * (standPayloads.ts), flags and scenarios read from the API. Only the presentation is new.
 * Endpoints: GET/PATCH /api/stand, GET/POST /api/stand/simulate, POST /api/stand/simulate/custom.
 */
import { useState, type FormEvent } from "react";
import type { ApiError } from "../../api/client";
import { getStand, listScenarios, patchStand, simulate, simulateCustom } from "../../api/stand";
import type { CrmMode, SimulateResult, StandState } from "../../api/types";
import { useSession, useT } from "../../app/session";
import { num } from "../../lib/format";
import { toApiError, useResource } from "../../lib/useResource";
import { Button, DataState, Field, Input, LabLine, LabSurface, PageHeader, Select, Textarea } from "../../ui";
import {
  CRM_MODES,
  CUSTOM_LEVELS,
  CUSTOM_METHODS,
  EMPTY_CUSTOM,
  customLogPayload,
  flagKeys,
  flagLabel,
  modeOf,
  modePayload,
  togglePayload,
  type CustomLogDraft,
} from "./standPayloads";
import styles from "./stand.module.css";

export function StandPage() {
  const { can, lang } = useSession();
  const t = useT();
  const allowed = can("stand.use");

  // the legacy reload(): stand snapshot and scenario catalog together
  const initial = useResource(
    async (signal) => {
      const [stand, scenarios] = await Promise.all([getStand({ signal }), listScenarios({ signal })]);
      return { stand, scenarios };
    },
    [],
    allowed,
  );

  const [patched, setPatched] = useState<StandState | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<SimulateResult | null>(null);
  const [custom, setCustom] = useState<CustomLogDraft>(EMPTY_CUSTOM);
  const [messageMissing, setMessageMissing] = useState(false);

  const snap = patched ?? initial.data?.stand ?? null;
  const mode = snap ? modeOf(snap) : "clean";

  const setCrmMode = async (next: CrmMode) => {
    try {
      setError(null);
      setPatched(await patchStand(modePayload(next)));
    } catch (err) {
      setError(toApiError(err));
    }
  };

  const toggle = async (key: string, value: boolean) => {
    try {
      setError(null);
      setPatched(await patchStand(togglePayload(mode, key, value)));
    } catch (err) {
      setError(toApiError(err));
    }
  };

  const runScenario = async (id: string, count?: number) => {
    try {
      setBusy(id);
      setError(null);
      setLast(await simulate(id, count));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const sendCustom = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const payload = customLogPayload(custom);
    setMessageMissing(payload === null);
    if (!payload) {
      e.currentTarget.querySelector<HTMLElement>("textarea")?.focus();
      return;
    }
    try {
      setBusy("custom");
      setError(null);
      setLast(await simulateCustom(payload));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const setField = <K extends keyof CustomLogDraft>(key: K, value: CustomLogDraft[K]) => setCustom((prev) => ({ ...prev, [key]: value }));

  return (
    <>
      <PageHeader
        title={t("Стенд", "Stand")}
        subtitle={t(
          "Лабораторный режим: дефекты, учебные уязвимости и генерация логов атак для CSIP",
          "Lab mode: faults, training vulnerabilities and attack-log injection for CSIP",
        )}
      />

      <DataState resource={initial}>
        {({ scenarios }) => (
          <>
            <div className={styles.console} role="status">
              {error && (
                <LabLine tone="danger">
                  [error]{error.status > 0 && ` HTTP ${error.status}`} {error.detail}
                  {error.requestId && <span className={styles.rid}> · request_id {error.requestId}</span>}
                </LabLine>
              )}
              {last && (
                <LabLine tone="ok">
                  [{t("отправлено", "shipped")}] {num(last.events)} × {last.scenario} ({last.attack})
                  {last.request_ids.length > 0 && (
                    <span className={styles.rid}>
                      {" · request_id "}
                      {last.request_ids.slice(0, 3).join(", ")}
                      {last.request_ids.length > 3 && ` +${last.request_ids.length - 3}`}
                    </span>
                  )}
                </LabLine>
              )}
              {!error && !last && <LabLine>[idle] {t("ожидание команды", "waiting for a command")}</LabLine>}
            </div>

            <div className={styles.layout}>
              <div className={styles.main}>
                <LabSurface title={t("Заготовки атак", "Attack presets")} meta={t("готовые пакеты событий", "ready-made event packs")}>
                  <ul className={styles.scenarios}>
                    {scenarios.map((s) => (
                      <li key={s.id} className={styles.scenario}>
                        <div className={styles.scenarioHead}>
                          <h3 className={styles.scenarioTitle}>{lang === "ru" ? s.title_ru : s.title_en}</h3>
                          <span className={styles.attack}>{s.attack}</span>
                        </div>
                        <p className={styles.scenarioText}>{lang === "ru" ? s.description_ru : s.description_en}</p>
                        <div className={styles.row}>
                          <Button size="sm" variant="primary" busy={busy === s.id} onClick={() => void runScenario(s.id)}>
                            {busy === s.id ? t("Отправка", "Sending") : t(`Отправить ${s.default_events}`, `Send ${s.default_events}`)}
                          </Button>
                          <Button size="sm" disabled={busy === s.id} onClick={() => void runScenario(s.id, 1)}>
                            {t("1 событие", "1 event")}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </LabSurface>

                <LabSurface title={t("Ручная отправка лога", "Manual log")} meta={t("файл, Elasticsearch и Sentry", "file, Elasticsearch and Sentry")}>
                  <form className={styles.form} onSubmit={(e) => void sendCustom(e)} noValidate>
                    <Field label={t("Сообщение", "Message")} required
                      error={messageMissing ? t("Введите текст сообщения лога", "Enter a log message") : undefined}>
                      {(p) => (
                        <Textarea {...p} rows={2} value={custom.message} onChange={(e) => setField("message", e.target.value)}
                          placeholder="repeated 403 on /api/admin after role change" />
                      )}
                    </Field>
                    <div className={styles.formGrid}>
                      <Field label="level">
                        {(p) => (
                          <Select {...p} value={custom.level}
                            onChange={(e) => setField("level", CUSTOM_LEVELS.find((l) => l === e.target.value) ?? custom.level)}>
                            {CUSTOM_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                          </Select>
                        )}
                      </Field>
                      <Field label="method">
                        {(p) => (
                          <Select {...p} value={custom.method}
                            onChange={(e) => setField("method", CUSTOM_METHODS.find((m) => m === e.target.value) ?? custom.method)}>
                            {CUSTOM_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                          </Select>
                        )}
                      </Field>
                      <Field label="path">
                        {(p) => <Input {...p} value={custom.path} onChange={(e) => setField("path", e.target.value)} />}
                      </Field>
                      <Field label="status_code">
                        {(p) => (
                          <Input {...p} type="number" min={100} max={599} value={custom.status_code}
                            onChange={(e) => setField("status_code", Number(e.target.value))} />
                        )}
                      </Field>
                      <Field label="action">
                        {(p) => <Input {...p} value={custom.action} onChange={(e) => setField("action", e.target.value)} />}
                      </Field>
                      <Field label="attack">
                        {(p) => <Input {...p} value={custom.attack} onChange={(e) => setField("attack", e.target.value)} placeholder="T1110" />}
                      </Field>
                      <Field label="client_ip">
                        {(p) => <Input {...p} value={custom.client_ip} onChange={(e) => setField("client_ip", e.target.value)} placeholder="203.0.113.10" />}
                      </Field>
                      <Field label="user_id">
                        {(p) => <Input {...p} value={custom.user_id} onChange={(e) => setField("user_id", e.target.value)} />}
                      </Field>
                      <Field label="count">
                        {(p) => (
                          <Input {...p} type="number" min={1} max={20} value={custom.count}
                            onChange={(e) => setField("count", Number(e.target.value))} />
                        )}
                      </Field>
                    </div>
                    <Field label="query">
                      {(p) => <Input {...p} value={custom.query} onChange={(e) => setField("query", e.target.value)} placeholder={"name=x' OR '1'='1"} />}
                    </Field>
                    <Field label="body">
                      {(p) => <Textarea {...p} rows={2} value={custom.body} onChange={(e) => setField("body", e.target.value)} placeholder={'{"role":"admin"}'} />}
                    </Field>
                    <Field label="user_agent">
                      {(p) => <Input {...p} value={custom.user_agent} onChange={(e) => setField("user_agent", e.target.value)} />}
                    </Field>
                    <div className={styles.row}>
                      <Button type="submit" variant="primary" busy={busy === "custom"}>
                        {busy === "custom" ? t("Отправка", "Sending") : t("Отправить лог", "Send log")}
                      </Button>
                      <Button variant="quiet" onClick={() => { setCustom(EMPTY_CUSTOM); setMessageMissing(false); }}>
                        {t("Очистить", "Clear")}
                      </Button>
                    </div>
                  </form>
                </LabSurface>
              </div>

              {snap && <StandRail snap={snap} mode={mode} onMode={(m) => void setCrmMode(m)} onToggle={(k, v) => void toggle(k, v)} />}
            </div>
          </>
        )}
      </DataState>
    </>
  );
}

type RailProps = {
  snap: StandState;
  mode: CrmMode;
  onMode: (mode: CrmMode) => void;
  onToggle: (key: string, value: boolean) => void;
};

function StandRail({ snap, mode, onMode, onToggle }: RailProps) {
  const t = useT();
  const faults = flagKeys(snap, "FAULT_");
  const vulns = flagKeys(snap, "VULN_");

  return (
    <div className={styles.rail}>
      <LabSurface title={t("Режим", "Mode")} meta={<span className={styles.modeMeta}>crm_mode={String(snap.crm_mode)}</span>}>
        <div className={styles.modes} role="group" aria-label={t("Режим стенда", "Stand mode")}>
          {CRM_MODES.map((m) => (
            <Button key={m} size="sm" variant={mode === m ? "primary" : "secondary"} aria-pressed={mode === m} onClick={() => onMode(m)}>
              {m}
            </Button>
          ))}
        </div>
        <p className={styles.railNote}>
          {t(
            "Флаги не накапливаются: каждое переключение задаёт стенд целиком, остальные флаги выключаются.",
            "Flags do not add up: each switch sets the whole stand, so the other flags are switched off.",
          )}
        </p>
      </LabSurface>

      {faults.length > 0 && (
        <FlagList title={t("Дефекты", "Faults")} meta={t("режим experiment", "experiment mode")} keys={faults} prefix="FAULT_" snap={snap} onToggle={onToggle} />
      )}
      {vulns.length > 0 && (
        <FlagList title={t("Уязвимости", "Vulnerabilities")} meta={t("режим vuln", "vuln mode")} keys={vulns} prefix="VULN_" snap={snap} onToggle={onToggle} />
      )}
    </div>
  );
}

function FlagList({ title, meta, keys, prefix, snap, onToggle }: {
  title: string;
  meta: string;
  keys: readonly string[];
  prefix: "FAULT_" | "VULN_";
  snap: StandState;
  onToggle: (key: string, value: boolean) => void;
}) {
  const on = keys.filter((k) => Boolean(snap[k])).length;
  return (
    <LabSurface title={title} meta={`${meta} · ${on}/${keys.length}`}>
      <ul className={styles.flags}>
        {keys.map((key) => (
          <li key={key}>
            <label className={styles.flag}>
              <input type="checkbox" checked={Boolean(snap[key])} onChange={(e) => onToggle(key, e.target.checked)} />
              <span className={styles.flagName}>{flagLabel(key, prefix)}</span>
              <span className={styles.flagState} aria-hidden="true">{snap[key] ? "on" : "off"}</span>
            </label>
          </li>
        ))}
      </ul>
    </LabSurface>
  );
}
