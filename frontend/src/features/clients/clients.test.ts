import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import type { Client, Enrollment } from "../../api/types";
import { positiveInt } from "../../lib/params";
import { checkIin, iinCheckDigit, iinProblemText } from "./iin";
import {
  CONTRACT_STATUS,
  DOCUMENT_KIND,
  clientPatch,
  draftOf,
  fileSize,
  isPaymentPlan,
  issueFor,
  labelOf,
  paymentPlanLabel,
  pickedTotal,
  suggestContractNumber,
  toneOf,
  unbilled,
} from "./labels";

const plain = (s: string) => s.replace(/\s/g, " ");
const TODAY = new Date(2026, 11, 18);

describe("checkIin (mirrors backend/app/iin.py)", () => {
  it("accepts an IIN whose check digit comes from the first weight set", () => {
    expect(checkIin("900115300003", TODAY)).toEqual({ ok: true, birthDate: "1990-01-15" });
  });

  it("accepts an IIN that needs the second weight set", () => {
    expect(iinCheckDigit("90011530040")).toBe(1);
    expect(checkIin("900115300401", TODAY)).toEqual({ ok: true, birthDate: "1990-01-15" });
  });

  it("rejects a prefix for which no check digit exists", () => {
    expect(iinCheckDigit("90011530120")).toBeNull();
    for (let d = 0; d <= 9; d++) expect(checkIin(`90011530120${d}`, TODAY)).toEqual({ ok: false, problem: "checksum" });
  });

  it("rejects a wrong check digit", () => {
    expect(checkIin("900115300004", TODAY)).toEqual({ ok: false, problem: "checksum" });
  });

  it("rejects anything but exactly 12 digits", () => {
    for (const bad of ["", "90011530000", "9001153000031", "90011530000a", " 900115300003", "9001 15300003"]) {
      expect(checkIin(bad, TODAY)).toEqual({ ok: false, problem: "format" });
    }
  });

  it("rejects a century digit outside 1..6", () => {
    expect(checkIin("900115000003", TODAY)).toEqual({ ok: false, problem: "century" });
    expect(checkIin("900115700003", TODAY)).toEqual({ ok: false, problem: "century" });
  });

  it("rejects an impossible calendar date", () => {
    expect(checkIin("900231300003", TODAY)).toEqual({ ok: false, problem: "date" });
    expect(checkIin("901301300003", TODAY)).toEqual({ ok: false, problem: "date" });
  });

  it("rejects a birth date in the future", () => {
    expect(checkIin("300115500003", TODAY)).toEqual({ ok: false, problem: "future" });
  });

  it("describes every problem in both languages", () => {
    expect(iinProblemText("checksum", "ru")).toMatch(/Контрольная/);
    expect(iinProblemText("format", "en")).toBe("An IIN has 12 digits");
  });
});

describe("labels", () => {
  it("labels contract statuses with a tone", () => {
    expect(labelOf(CONTRACT_STATUS, "active", "ru")).toBe("Активен");
    expect(toneOf(CONTRACT_STATUS, "cancelled")).toBe("danger");
  });

  it("shows an unknown value as is, in a neutral tone", () => {
    expect(labelOf(DOCUMENT_KIND, "selfie", "en")).toBe("selfie");
    expect(toneOf(CONTRACT_STATUS, "archived")).toBe("neutral");
  });

  it("names payment plans", () => {
    expect(paymentPlanLabel(0, "ru")).toBe("Одним платежом");
    expect(paymentPlanLabel(6, "en")).toBe("6 monthly installments");
    expect(isPaymentPlan(12)).toBe(true);
    expect(isPaymentPlan(4)).toBe(false);
  });

  it("formats file sizes", () => {
    expect(fileSize(512, "en")).toBe("512 B");
    expect(plain(fileSize(12_800, "ru"))).toBe("12,5 КБ");
    expect(fileSize(1_572_864, "en")).toBe("1.5 MB");
  });
});

describe("contract helpers", () => {
  const enrollment = (id: number, price: string, contract_id: number | null = null): Enrollment => ({
    id, client_id: 1, course_id: id, contract_id, package_id: null, price_kzt: price, discount_pct: 0, created_at: "2026-12-01T10:00:00Z",
    group_id: null, group_name: null,
  });

  it("keeps only enrollments without a contract", () => {
    expect(unbilled([enrollment(1, "100"), enrollment(2, "200", 9)]).map((e) => e.id)).toEqual([1]);
  });

  it("sums the picked enrollments", () => {
    const rows = [enrollment(1, "150000.00"), enrollment(2, "90000.50"), enrollment(3, "10")];
    expect(pickedTotal(rows, new Set([1, 2]))).toBe(240000.5);
    expect(pickedTotal(rows, new Set())).toBe(0);
  });

  it("suggests a contract number in the legacy format", () => {
    expect(suggestContractNumber(42, new Date(1_765_000_012_345))).toBe("BA-2025-42-12345");
  });
});

describe("clientPatch", () => {
  const client: Client = {
    id: 7, name: "Айгерим Сапарова", iin: "900115300003", phone: "+77011234567", email: null, birth_date: null,
    owner_id: 2, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
  };

  it("sends nothing when nothing changed", () => {
    expect(clientPatch(client, draftOf(client))).toEqual({});
  });

  it("sends only changed fields, trimmed, and null for an emptied field", () => {
    const draft = { ...draftOf(client), name: " Айгерим Сапарова-Ким ", phone: "  ", email: "a@example.kz" };
    expect(clientPatch(client, draft)).toEqual({ name: "Айгерим Сапарова-Ким", phone: null, email: "a@example.kz" });
  });

  it("never sends the IIN or a role", () => {
    const body = clientPatch(client, { ...draftOf(client), birth_date: "1990-01-15" });
    expect(body).toEqual({ birth_date: "1990-01-15" });
    expect(Object.keys(body)).not.toContain("iin");
    expect(Object.keys(body)).not.toContain("role");
  });
});

describe("issueFor / positiveInt", () => {
  it("finds the 422 message of a body field", () => {
    const err = new ApiError(422, "email: bad", "rid-1", [{ loc: ["body", "email"], msg: "value is not a valid email address" }]);
    expect(issueFor(err, "email")).toBe("value is not a valid email address");
    expect(issueFor(err, "name")).toBeUndefined();
    expect(issueFor(null, "email")).toBeUndefined();
  });

  it("parses only positive integers (lib/params)", () => {
    expect(positiveInt("12")).toBe(12);
    for (const bad of [undefined, null, "", "0", "-3", "1.5", "12abc", "99999999999999999999"]) expect(positiveInt(bad)).toBeNull();
  });
});
