import styles from "./BarChart.module.css";

export type BarDatum = { key: string; label: string; value: number };

export type BarChartProps = {
  /** Visible caption; also names the data table for screen readers. */
  title: string;
  data: readonly BarDatum[];
  /** Formats values for the hover label, the highlighted bar and the table. */
  format: (value: number) => string;
  /** The one bar that matters (e.g. the current month) gets the accent; the rest stay neutral. */
  highlightKey?: string;
  valueHeader?: string;
  labelHeader?: string;
  height?: number;
};

/**
 * Single-series column chart: neutral bars on a quiet baseline, one accent bar, value on hover.
 * The plot is aria-hidden; a visually hidden table carries the same numbers for screen readers.
 */
export function BarChart({ title, data, format, highlightKey, valueHeader = "", labelHeader = "", height = 160 }: BarChartProps) {
  const max = Math.max(0, ...data.map((d) => d.value));
  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>{title}</figcaption>
      <div className={styles.plot} style={{ height }} aria-hidden="true">
        {data.map((d) => {
          const ratio = max > 0 ? Math.max(0, d.value) / max : 0;
          const highlighted = d.key === highlightKey;
          return (
            <div key={d.key} className={styles.column}>
              <div className={styles.track}>
                <span className={`${styles.value} ${highlighted ? styles.valueShown : ""}`}>{format(d.value)}</span>
                <div className={`${styles.bar} ${highlighted ? styles.highlight : ""}`} style={{ height: `${(ratio * 100).toFixed(2)}%` }} />
              </div>
              <span className={styles.label}>{d.label}</span>
            </div>
          );
        })}
      </div>
      <table className="q-sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{labelHeader}</th>
            <th scope="col">{valueHeader}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.label}</th>
              <td>{format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
