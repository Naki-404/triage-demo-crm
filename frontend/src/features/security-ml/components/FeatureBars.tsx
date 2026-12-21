import type { FeatureContribution } from "../../../api/types";
import { useT } from "../../../app/session";
import { featureLabel, featureShort, percent } from "../mlLabels";
import styles from "../SecurityMl.module.css";

/**
 * Top features as a short ranked list with thin bars. The percentage is text, the bar only repeats it,
 * and each name carries its full meaning as the accessible name.
 */
export function FeatureBars({ items, label }: { items: readonly FeatureContribution[]; label: string }) {
  const t = useT();
  if (items.length === 0) return <span className={styles.barName}>{t("нет отклонений", "no deviation")}</span>;
  return (
    <ul className={styles.bars} aria-label={label}>
      {items.map((f) => {
        const pct = percent(f.contribution);
        const full = featureLabel(f.name);
        const short = featureShort(f.name);
        return (
          <li key={f.name}>
            <span className={styles.barName} title={`${f.name}: ${t(full.ru, full.en)}`}>
              <span aria-hidden="true">{t(short.ru, short.en)}</span>
              <span className="q-sr-only">{t(full.ru, full.en)}</span>
            </span>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.bar} style={{ width: `${pct}%` }} />
            </span>
            <span className={styles.pct}>{pct}%</span>
          </li>
        );
      })}
    </ul>
  );
}
