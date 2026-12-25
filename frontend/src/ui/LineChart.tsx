/**
 * Single-series line chart for a trend (revenue by month): SVG in real pixels, a muted grid, labelled axes,
 * the tracked point in gold. The plot is an image with a one-sentence summary; the same numbers are one
 * click away as a table ("Show as table"), so nothing depends on seeing the line.
 */
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { lineGeometry, type LinePoint } from "./lineGeometry";
import styles from "./LineChart.module.css";

export type { LinePoint } from "./lineGeometry";

export type LineChartProps = {
  /** Visible caption of the figure. */
  title: string;
  data: readonly LinePoint[];
  /** Full value, for the highlighted point, hover and the table. */
  format: (value: number) => string;
  /** Short value for the y-axis ticks, e.g. "1,2 млн". */
  formatTick: (value: number) => string;
  xLabel: string;
  yLabel: string;
  /** One sentence describing the trend, read as the image's name. */
  summary: string;
  /** The point that matters (e.g. the current month) gets the accent and keeps its value label. */
  highlightKey?: string;
  /** Labels of the table toggle, in the page language; the table headers reuse xLabel and yLabel. */
  tableText: { show: string; hide: string };
  height?: number;
};

const MARGIN = { left: 64, right: 28, top: 40, bottom: 44 };
const FALLBACK_WIDTH = 720;

/** Width of an element, kept in sync with ResizeObserver (cleaned up on unmount). */
function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(240, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export function LineChart({ title, data, format, formatTick, xLabel, yLabel, summary, highlightKey, tableText, height = 240 }: LineChartProps) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);
  const captionId = useId();
  const tableId = useId();

  const g = lineGeometry(data, { width, height, ...MARGIN });
  const half = g.points.length > 1 ? (g.plotRight - g.plotLeft) / (g.points.length - 1) / 2 : (g.plotRight - g.plotLeft) / 2;
  const labelled = new Set([highlightKey, hover].filter(Boolean));

  return (
    <figure className={styles.figure} aria-labelledby={captionId}>
      <div className={styles.head}>
        <figcaption id={captionId} className={styles.caption}>{title}</figcaption>
        <button type="button" className={styles.toggle} aria-expanded={showTable} aria-controls={tableId} onClick={() => setShowTable((v) => !v)}>
          {showTable ? tableText.hide : tableText.show}
        </button>
      </div>

      <div ref={boxRef} className={styles.box}>
        <svg className={styles.svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
          {g.ticks.map((t) => (
            <g key={t.value}>
              <line className={t.value === 0 ? styles.base : styles.grid} x1={g.plotLeft} x2={g.plotRight} y1={t.y} y2={t.y} />
              <text className={styles.tick} x={g.plotLeft - 8} y={t.y} textAnchor="end" dominantBaseline="middle">
                {formatTick(t.value)}
              </text>
            </g>
          ))}

          <path className={styles.area} d={g.area} />
          <path className={styles.line} d={g.line} />

          {g.points.map(({ x, y, point }, i) => {
            const lead = point.key === highlightKey;
            const anchor = i === 0 && g.points.length > 1 ? "start" : i === g.points.length - 1 && g.points.length > 1 ? "end" : "middle";
            return (
              <g key={point.key}>
                <circle className={lead ? styles.lead : styles.dot} cx={x} cy={y} r={lead ? 4.5 : 3} />
                {labelled.has(point.key) && (
                  <text className={lead ? styles.valueLead : styles.value} x={x} y={y - 12} textAnchor={anchor}>
                    {format(point.value)}
                  </text>
                )}
                <text className={lead ? styles.monthLead : styles.month} x={x} y={g.baseline + 18} textAnchor="middle">
                  {point.label}
                </text>
                <rect
                  className={styles.hit}
                  x={x - half}
                  y={0}
                  width={half * 2}
                  height={g.baseline}
                  onMouseEnter={() => setHover(point.key)}
                  onMouseLeave={() => setHover((h) => (h === point.key ? null : h))}
                />
              </g>
            );
          })}

          <text className={styles.axis} x={g.plotLeft} y={12}>{yLabel}</text>
          <text className={styles.axis} x={g.plotRight} y={height - 4} textAnchor="end">{xLabel}</text>
        </svg>
      </div>

      <div id={tableId} hidden={!showTable}>
        <table className={styles.table}>
          <caption className="q-sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col">{xLabel}</th>
              <th scope="col" className={styles.end}>{yLabel}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key}>
                <th scope="row">{d.label}</th>
                <td className={styles.end}>{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
