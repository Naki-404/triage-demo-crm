import { useState } from "react";
import type { ApiError } from "../../../api/client";
import { getClientTax } from "../../../api/customers";
import type { TaxStatus } from "../../../api/types";
import { useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, ErrorNotice, Section } from "../../../ui";
import styles from "../clients.module.css";

type TaxState = { kind: "idle" } | { kind: "loading" } | { kind: "ok"; data: TaxStatus } | { kind: "error"; error: ApiError };

function show(value: unknown): string {
  if (value === null || value === undefined) return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/**
 * Tax status from the outside ESF service (GET /customers/{id}/tax). Render only when can("clients.tax"):
 * the parent never mounts it for a viewer. Requested on demand, never on page load.
 */
export function TaxPanel({ clientId }: { clientId: number }) {
  const t = useT();
  const [state, setState] = useState<TaxState>({ kind: "idle" });

  async function check() {
    setState({ kind: "loading" });
    try {
      setState({ kind: "ok", data: await getClientTax(clientId) });
    } catch (err) {
      setState({ kind: "error", error: toApiError(err) });
    }
  }

  return (
    <Section
      title={t("Налоговый статус (ЭСФ)", "Tax status (ESF)")}
      aside={
        <Button size="sm" onClick={check} busy={state.kind === "loading"}>
          {state.kind === "idle" ? t("Запросить", "Check") : t("Запросить снова", "Check again")}
        </Button>
      }
    >
      <div aria-live="polite">
        {state.kind === "idle" && <p className={styles.panelNote}>{t("Ещё не запрашивался", "Not requested yet")}</p>}
        {state.kind === "loading" && <p className={styles.panelNote}>{t("Запрос в налоговую службу", "Asking the tax service")}</p>}
        {state.kind === "error" && <ErrorNotice error={state.error} title={t("Налоговая служба не ответила", "The tax service did not answer")} />}
        {state.kind === "ok" &&
          (Object.keys(state.data).length === 0 ? (
            <p className={styles.panelNote}>{t("Пустой ответ", "Empty answer")}</p>
          ) : (
            <dl className={styles.profile}>
              {Object.entries(state.data).map(([key, value]) => (
                <div key={key} style={{ display: "contents" }}>
                  <dt>{key}</dt>
                  <dd className={typeof value === "number" ? styles.mono : undefined}>{show(value)}</dd>
                </div>
              ))}
            </dl>
          ))}
      </div>
    </Section>
  );
}
