/** Pure geometry for LineChart: a rounded y scale, tick values and SVG paths in pixel space. */

export type LinePoint = { readonly key: string; readonly label: string; readonly value: number };

/** Plot box inside the SVG: total size and the margins kept for the axis labels. */
export type Frame = { width: number; height: number; left: number; right: number; top: number; bottom: number };

export type PlacedPoint = { x: number; y: number; point: LinePoint };

export type Geometry = {
  points: PlacedPoint[];
  /** Polyline through the points ("M x y L x y ..."); empty without data. */
  line: string;
  /** The line closed down to the baseline, for a flat tint under it. */
  area: string;
  ticks: { value: number; y: number }[];
  baseline: number;
  plotLeft: number;
  plotRight: number;
};

/** Smallest 1 / 2 / 2.5 / 5 × 10^n at or above `max`; 1 for an empty or non-positive series. */
export function niceCeil(max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const f = max / magnitude;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * magnitude;
}

/** Number of tick steps that keeps every tick a round number for a `niceCeil` top (5 -> 0,1..5; 2 -> 0,0.5..2). */
export function niceTickCount(top: number): number {
  if (!Number.isFinite(top) || top <= 0) return 4;
  const lead = Math.round((top / 10 ** Math.floor(Math.log10(top))) * 10) / 10;
  return lead === 2 ? 4 : 5;
}

/** `count + 1` evenly spaced values from 0 to `top`. */
export function tickValues(top: number, count = 4): number[] {
  return Array.from({ length: count + 1 }, (_, i) => (top * i) / count);
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Places the points: x spread evenly across the plot (one point sits in the middle), y on a 0-based nice scale. */
export function lineGeometry(data: readonly LinePoint[], frame: Frame, tickCount?: number): Geometry {
  const plotLeft = frame.left;
  const plotRight = Math.max(frame.left, frame.width - frame.right);
  const plotTop = frame.top;
  const baseline = Math.max(frame.top, frame.height - frame.bottom);
  const top = niceCeil(Math.max(0, ...data.map((d) => d.value)));
  const y = (v: number) => r1(baseline - (Math.max(0, v) / top) * (baseline - plotTop));
  const step = data.length > 1 ? (plotRight - plotLeft) / (data.length - 1) : 0;
  const x = (i: number) => r1(data.length > 1 ? plotLeft + i * step : (plotLeft + plotRight) / 2);

  const points = data.map((point, i) => ({ x: x(i), y: y(point.value), point }));
  const line = points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const area = first && last ? `${line} L${last.x} ${baseline} L${first.x} ${baseline} Z` : "";
  const ticks = tickValues(top, tickCount ?? niceTickCount(top)).map((value) => ({ value, y: y(value) }));
  return { points, line, area, ticks, baseline, plotLeft, plotRight };
}
