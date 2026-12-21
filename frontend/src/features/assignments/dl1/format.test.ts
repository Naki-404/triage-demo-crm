import { describe, expect, it } from "vitest";
import { cellValue, count, fixed, msPer10k, percent, seconds, signed } from "./format";

describe("DL-1 number formatting", () => {
  it("prints metrics with fixed decimals and a dash for missing values", () => {
    expect(fixed(0.97781235, 4)).toBe("0.9778");
    expect(fixed(0.9999466, 6)).toBe("0.999947");
    expect(fixed(undefined)).toBe("—");
    expect(fixed(Number.NaN)).toBe("—");
  });

  it("signs differences with a true minus and no sign on zero", () => {
    expect(signed(0.0123)).toBe("+0.0123");
    expect(signed(-0.004)).toBe("−0.0040");
    expect(signed(0.00001)).toBe("0.0000");
  });

  it("groups counts like the rest of the SPA", () => {
    expect(count(2830743).replace(/\s/g, " ")).toBe("2 830 743");
    expect(count(undefined)).toBe("—");
  });

  it("shows inference per 10k flows in milliseconds", () => {
    expect(msPer10k(0.0003509)).toBe("0.351");
    expect(msPer10k(0.0435538)).toBe("43.55");
    expect(seconds(34.343)).toBe("34.3");
    expect(percent(80.3)).toBe("80.30 %");
  });

  it("formats grid cells by column kind", () => {
    expect(cellValue("val_PR_AUC", 0.97769761529, "en")).toBe("0.977698");
    expect(cellValue("fit_s", 5.73, "en")).toBe("5.7");
    expect(cellValue("converged", true, "ru")).toBe("да");
    expect(cellValue("hidden", [256, 128], "en")).toBe("256, 128");
    expect(cellValue("class_weight", null, "en")).toBe("—");
    expect(cellValue("C", 0.001, "en")).toBe("0.001");
    expect(cellValue("train_rows", 1539412, "en").replace(/\s/g, " ")).toBe("1 539 412");
  });
});
