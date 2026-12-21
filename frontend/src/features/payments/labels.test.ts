import { describe, expect, it } from "vitest";
import { isPaymentStatus, PAYMENT_STATUS, PAYMENT_STATUSES, paymentSource, paymentStatusOf } from "./labels";

describe("payment labels", () => {
  it("has a label for every status the filter offers", () => {
    expect(PAYMENT_STATUSES.every((s) => PAYMENT_STATUS[s].ru && PAYMENT_STATUS[s].en)).toBe(true);
  });
  it("accepts only known statuses from the URL", () => {
    expect(isPaymentStatus("refunded")).toBe(true);
    expect(isPaymentStatus("paid;drop")).toBe(false);
    expect(isPaymentStatus(null)).toBe(false);
  });
  it("shows the card digits or the desk", () => {
    expect(paymentSource({ card_last4: "4242" }, "en")).toBe("•••• 4242");
    expect(paymentSource({ card_last4: null }, "ru")).toBe("Касса");
  });
});

describe("status labels from the server", () => {
  it("never throw on a status the SPA does not know yet", () => {
    expect(paymentStatusOf("paid").en).toBe("Paid");
    expect(paymentStatusOf("chargeback")).toEqual({ ru: "chargeback", en: "chargeback", tone: "neutral" });
    expect(paymentStatusOf("constructor").tone).toBe("neutral");
  });
});
