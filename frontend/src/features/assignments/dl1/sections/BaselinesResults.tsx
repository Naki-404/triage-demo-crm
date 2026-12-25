import { useSession } from "../../../../app/session";
import { tr, type Lang } from "../../../../lib/format";
import { DataTable } from "../../../../ui";
import { parseBaselines, type FinalModel } from "../artifacts";
import { cellValue, count, fixed, msPer10k, seconds } from "../format";
import { GridTable } from "../GridTable";
import { NoKnownFields } from "../TaskSection";
import styles from "../Dl1.module.css";

const MODEL_NAMES: Record<string, [string, string]> = {
  logreg: ["Логистическая регрессия", "Logistic regression"],
  hgb: ["Градиентный бустинг (HistGradientBoosting)", "Gradient boosting (HistGradientBoosting)"],
  mlp: ["MLP", "MLP"],
};

export function modelName(key: string, lang: Lang): string {
  const n = MODEL_NAMES[key];
  return n ? tr(lang, n[0], n[1]) : key;
}

/** Task 3: the final fits (chosen on validation PR-AUC), their full parameters, and the tuning grids. */
export function BaselinesResults({ data }: { data: unknown }) {
  const { lang } = useSession();
  const b = parseBaselines(data);
  if (b.finals.length === 0 && b.grids.length === 0) return <NoKnownFields />;

  return (
    <div className={styles.stack}>
      {b.finals.length > 0 && (
        <DataTable<FinalModel>
          caption={tr(lang, "Финальные модели, обученные на всём train", "Final models, fitted on the full train split")}
          columns={[
            { id: "model", header: tr(lang, "Модель", "Model"), cell: (r) => modelName(r.key, lang) },
            { id: "pr", header: "Val PR-AUC", align: "end", cell: (r) => fixed(r.valPrAuc, 6) },
            { id: "rows", header: tr(lang, "Строк train", "Train rows"), align: "end", cell: (r) => count(r.trainRows) },
            { id: "train", header: tr(lang, "Обучение, с", "Train, s"), align: "end", cell: (r) => seconds(r.trainS) },
            { id: "infer", header: tr(lang, "Инференс 10k, мс", "Infer 10k, ms"), align: "end", cell: (r) => msPer10k(r.inferSPer10k) },
          ]}
          rows={b.finals}
          rowKey={(r) => r.key}
        />
      )}

      {b.finals.map((f) =>
        f.params.length > 0 ? (
          <details key={f.key} className={styles.details}>
            <summary>
              {tr(lang, "Параметры", "Parameters")}: {modelName(f.key, lang)}
            </summary>
            <dl className={styles.params}>
              {f.params.map(([k, v]) => (
                <div key={k} className={styles.param}>
                  <dt>{k}</dt>
                  <dd>{cellValue(k, v, lang)}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : null,
      )}

      {b.grids.map(({ key, grid }) => (
        <details key={key} className={styles.details}>
          <summary>
            {tr(lang, "Сетка подбора", "Tuning grid")}: {modelName(key, lang)} · {grid.rows.length} {tr(lang, "конфигураций", "configurations")}
            {b.tuningRows !== undefined && ` · ${tr(lang, "подвыборка", "subsample")} ${count(b.tuningRows)} ${tr(lang, "строк", "rows")}`}
          </summary>
          <GridTable grid={grid} markBest caption={`${tr(lang, "Сетка подбора", "Tuning grid")}: ${modelName(key, lang)}`} />
        </details>
      ))}
    </div>
  );
}
