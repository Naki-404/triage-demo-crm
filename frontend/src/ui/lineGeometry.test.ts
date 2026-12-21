import { describe, expect, it } from "vitest";
import { lineGeometry, niceCeil, niceTickCount, tickValues } from "./lineGeometry";

describe("line geometry", () => {
  it("rounds the scale up to a readable step", () => {
    expect(niceCeil(0)).toBe(1);
    expect(niceCeil(830_000)).toBe(1_000_000);
    expect(niceCeil(2_400_000)).toBe(2_500_000);
    expect(niceCeil(3_100_000)).toBe(5_000_000);
    expect(tickValues(100, 4)).toEqual([0, 25, 50, 75, 100]);
  });
  const frame = { width: 400, height: 200, left: 40, right: 20, top: 20, bottom: 30 };
  it("spreads points across the plot and puts zero on the baseline", () => {
    const g = lineGeometry(
      [
        { key: "a", label: "a", value: 0 },
        { key: "b", label: "b", value: 50 },
        { key: "c", label: "c", value: 100 },
      ],
      frame,
    );
    expect(g.points.map((p) => p.x)).toEqual([40, 210, 380]);
    expect(g.points.map((p) => p.y)).toEqual([170, 95, 20]);
    expect(g.line).toBe("M40 170 L210 95 L380 20");
    expect(g.area).toBe("M40 170 L210 95 L380 20 L380 170 L40 170 Z");
    expect(g.ticks[0]).toEqual({ value: 0, y: 170 });
  });
  it("centres a single point and draws nothing without data", () => {
    expect(lineGeometry([{ key: "a", label: "a", value: 5 }], frame).points[0]?.x).toBe(210);
    const empty = lineGeometry([], frame);
    expect(empty.line).toBe("");
    expect(empty.area).toBe("");
  });
});

describe("niceTickCount", () => {
  it("keeps every tick round for each nice top", () => {
    for (const top of [1, 2, 2.5, 5, 10, 5_000_000, 2_000_000, 250_000]) {
      const ticks = tickValues(top, niceTickCount(top));
      const first = ticks[1] ?? 1;
      const step = first / 10 ** Math.floor(Math.log10(first));
      expect([1, 2, 5]).toContain(Math.round(step * 1e6) / 1e6);
    }
  });
});
