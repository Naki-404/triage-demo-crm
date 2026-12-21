import { describe, expect, it } from "vitest";
import { compactKzt, deltaText, deltaTone, funnelRows, funnelTotal, revenueDelta, revenuePoints, revenueSummary } from "./overview";

describe("revenueDelta", () => {
  it("compares with last month in whole percent", () => {
    expect(revenueDelta("120000.00", "100000.00")).toBe(20);
    expect(revenueDelta("50000", "100000")).toBe(-50);
  });
  it("is null when last month had no revenue", () => {
    expect(revenueDelta("50000", "0.00")).toBeNull();
  });
});

describe("deltaText and deltaTone", () => {
  it("says what the change compares to, with a true minus", () => {
    expect(deltaText(12, "ru")).toBe("+12 % к прошлому месяцу");
    expect(deltaText(-5, "en")).toBe("−5 % vs last month");
    expect(deltaText(null, "en")).toBe("No revenue last month");
  });
  it("tones growth, decline and no change", () => {
    expect(deltaTone(3)).toBe("ok");
    expect(deltaTone(-3)).toBe("danger");
    expect(deltaTone(0)).toBe("neutral");
    expect(deltaTone(null)).toBe("neutral");
  });
});

describe("compactKzt", () => {
  it("shortens large tick values", () => {
    expect(compactKzt(0, "ru")).toBe("0");
    expect(compactKzt(1_500_000, "en")).toBe("1.5M");
  });
});

describe("revenue points and summary", () => {
  const rows = [
    { month: "2026-11", amount_kzt: "300000.00" },
    { month: "2026-12", amount_kzt: "120000.00" },
  ];
  it("turns months into chart points", () => {
    const pts = revenuePoints(rows, "en");
    expect(pts.map((p) => [p.key, p.value])).toEqual([["2026-11", 300000], ["2026-12", 120000]]);
  });
  it("names the best and the latest month", () => {
    const text = revenueSummary(revenuePoints(rows, "en"), "en");
    expect(text).toContain("highest 300");
    expect(text).toContain("latest month 120");
    expect(revenueSummary([], "ru")).toBe("Выручки за период нет");
  });
});

describe("funnel", () => {
  const funnel = { stages: { new: 10, contacted: 5, trial: 4, offer: 2, won: 1, lost: 3 } };
  it("keeps pipeline order without lost, scaled to the largest stage", () => {
    const rows = funnelRows(funnel);
    expect(rows.map((r) => r.stage)).toEqual(["new", "contacted", "trial", "offer", "won"]);
    expect(rows[0]?.ratio).toBe(1);
    expect(rows[1]?.ratio).toBe(0.5);
  });
  it("handles an empty funnel", () => {
    const empty = { stages: { new: 0, contacted: 0, trial: 0, offer: 0, won: 0, lost: 0 } };
    expect(funnelRows(empty).every((r) => r.ratio === 0)).toBe(true);
    expect(funnelTotal(funnel)).toBe(25);
  });
});
