import { describe, expect, it } from "vitest";
import { contractStatusOf, installmentLabel } from "./labels";

describe("contract and installment labels from the server", () => {
  it("never throw on a status the SPA does not know yet", () => {
    expect(contractStatusOf("active").tone).toBe("info");
    expect(contractStatusOf("frozen")).toEqual({ ru: "frozen", en: "frozen", tone: "neutral" });
    expect(installmentLabel({ status: "scheduled", overdue: true }).en).toBe("Overdue");
    expect(installmentLabel({ status: "postponed" as "scheduled", overdue: false }).en).toBe("postponed");
  });
});
