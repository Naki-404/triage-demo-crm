import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import { actionErrorText, amountProblemText, friendlyError } from "./messages";

describe("actionErrorText", () => {
  it("explains the manager refund limit on 403", () => {
    const text = actionErrorText("refund", new ApiError(403, "Refunds above 100000 KZT need an administrator"), "ru");
    expect(text).toContain("только администратор");
    expect(text).toContain("100");
  });
  it("names the known conflicts", () => {
    expect(actionErrorText("sign", new ApiError(409, "x"), "en")).toBe("Only a draft can be signed");
    expect(actionErrorText("payment", new ApiError(409, "x"), "en")).toBe("Payments are taken on active contracts only");
    expect(actionErrorText("refund", new ApiError(400, "x"), "en")).toBe("The refund is larger than the payment");
  });
  it("keeps the server detail for anything else", () => {
    expect(actionErrorText("payment", new ApiError(500, "Internal Server Error"), "en")).toBe("Internal Server Error");
  });
  it("keeps status and request id in the friendly error", () => {
    const e = friendlyError("refund", new ApiError(403, "x", "req-42"), "en");
    expect(e.status).toBe(403);
    expect(e.requestId).toBe("req-42");
    expect(e.detail).toContain("administrator");
  });
});

describe("amountProblemText", () => {
  it("states the limit", () => {
    expect(amountProblemText("above_max", "en", 200000)).toMatch(/^At most 200/);
    expect(amountProblemText("empty", "ru")).toBe("Укажите сумму");
  });
});
