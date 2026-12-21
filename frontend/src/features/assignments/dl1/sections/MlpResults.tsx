import { useSession } from "../../../../app/session";
import { tr } from "../../../../lib/format";
import { Stat, StatRow } from "../../../../ui";
import { parseMlp } from "../artifacts";
import { cellValue, count, fixed, msPer10k, seconds } from "../format";
import { GridTable } from "../GridTable";
import { NoKnownFields } from "../TaskSection";
import styles from "../Dl1.module.css";

/** Task 4: validation PR-AUC over seeds (mean ± std), size and cost, the chosen config, seeds and the search. */
export function MlpResults({ data }: { data: unknown }) {
  const { lang } = useSession();
  const m = parseMlp(data);
  if (m.valPrAucMean === undefined && m.seeds.rows.length === 0 && m.search.rows.length === 0) return <NoKnownFields />;
  const nSeeds = m.seeds.rows.length;

  return (
    <div className={styles.stack}>
      <StatRow>
        <Stat
          label={nSeeds > 0
            ? tr(lang, `Val PR-AUC, среднее по ${nSeeds} сидам`, `Val PR-AUC, mean over ${nSeeds} seeds`)
            : tr(lang, "Val PR-AUC, среднее по сидам", "Val PR-AUC, mean over seeds")}
          value={fixed(m.valPrAucMean, 6)}
          note={`± ${fixed(m.valPrAucStd, 6)} ${tr(lang, "(стандартное отклонение)", "(standard deviation)")}`}
        />
        <Stat label={tr(lang, "Обучаемых параметров", "Trainable parameters")} value={count(m.parameters)} />
        <Stat
          label={tr(lang, "Обучение на сид, с", "Training per seed, s")}
          value={seconds(m.trainSMean)}
          note={`${tr(lang, "всего", "total")} ${seconds(m.trainSTotal)} ${tr(lang, "с", "s")}`}
        />
        <Stat
          label={tr(lang, "Инференс 10k потоков, мс", "Inference per 10k flows, ms")}
          value={msPer10k(m.inferSPer10k)}
          note={[m.torch && `torch ${m.torch}`, m.threads !== undefined && `${m.threads} ${tr(lang, "потоков CPU", "CPU threads")}`]
            .filter(Boolean)
            .join(" · ") || undefined}
        />
      </StatRow>

      {m.config.length > 0 && (
        <div>
          <h3 className={styles.subhead}>{tr(lang, "Выбранная конфигурация", "Chosen configuration")}</h3>
          <dl className={styles.params}>
            {m.config.map(([k, v]) => (
              <div key={k} className={styles.param}>
                <dt>{k}</dt>
                <dd>{cellValue(k, v, lang)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {nSeeds > 0 && (
        <GridTable grid={m.seeds} caption={tr(lang, "Финальные прогоны по сидам (early stopping по val PR-AUC)", "Final runs per seed (early stopping on val PR-AUC)")} />
      )}

      {m.search.rows.length > 0 && (
        <GridTable grid={m.search} markBest caption={tr(lang, "Поиск конфигурации по val PR-AUC", "Configuration search on val PR-AUC")} />
      )}
    </div>
  );
}
