import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import type { ScoredRequest } from "../../api/types";
import {
  bandLabel,
  byAnomaly,
  bytesText,
  classifyMlError,
  featureLabel,
  hourText,
  issueField,
  parseLoadError,
  percent,
  scoreText,
} from "./mlLabels";

// The public messages of backend/app/ml/errors.py, as the router sends them in `detail`.
const err = (status: number, detail: string) => new ApiError(status, detail, "req-1");

describe("classifyMlError", () => {
  it.each([
    [503, "ML model unavailable", "model_unavailable", "ml.model_unavailable"],
    [503, "ML scoring is busy, retry later", "overloaded", "ml.overloaded"],
    [500, "ML model does not match the feature schema", "schema_mismatch", "ml.schema_mismatch"],
    [422, '{"message":"Invalid request features","errors":[]}', "input_invalid", "ml.input_invalid"],
    [504, "ML scoring timed out", "timeout", "ml.timeout"],
  ])("maps %i %s to %s", (status, detail, kind, action) => {
    const info = classifyMlError(err(status, detail));
    expect(info.kind).toBe(kind);
    expect(info.action).toBe(action);
    expect(info.meaning.ru).not.toBe("");
    expect(info.meaning.en).not.toBe("");
  });

  it("does not call an unrelated 500 a schema mismatch", () => {
    expect(classifyMlError(err(500, "Internal Server Error")).kind).toBe("other");
  });

  it("treats no answer as a network failure and 403 as forbidden", () => {
    expect(classifyMlError(err(0, "Network error")).kind).toBe("network");
    expect(classifyMlError(err(403, "Forbidden")).kind).toBe("forbidden");
  });

  it("does not offer a retry for failures a retry cannot fix", () => {
    expect(classifyMlError(err(500, "ML model does not match the feature schema")).retryable).toBe(false);
    expect(classifyMlError(err(422, "{}")).retryable).toBe(false);
    expect(classifyMlError(err(504, "ML scoring timed out")).retryable).toBe(true);
  });
});

describe("parseLoadError", () => {
  it("reads the kind prefix of /api/ml/status load_error", () => {
    expect(parseLoadError("model_unavailable: model file not found")).toEqual({
      kind: "model_unavailable",
      message: "model file not found",
    });
    expect(parseLoadError("schema_mismatch: feature_version req-v0 != req-v1").kind).toBe("schema_mismatch");
  });

  it("keeps an unknown text whole", () => {
    expect(parseLoadError("something odd")).toEqual({ kind: null, message: "something odd" });
    expect(parseLoadError("error: base failure").kind).toBeNull();
  });
});

describe("labels and figures", () => {
  it("names every req-v1 feature and falls back to the raw name", () => {
    for (const name of [
      "method_write", "status_4xx", "status_auth_denied", "status_5xx", "log_latency_ms", "log_response_kb",
      "role_anonymous", "role_admin", "off_hours", "route_sensitive", "route_unmatched",
    ]) {
      expect(featureLabel(name).en).not.toBe(name);
    }
    expect(featureLabel("new_feature")).toEqual({ ru: "new_feature", en: "new_feature" });
  });

  it("gives each band a word and a tone", () => {
    expect(bandLabel("low")).toMatchObject({ en: "Low", tone: "ok" });
    expect(bandLabel("medium")).toMatchObject({ en: "Medium", tone: "warn" });
    expect(bandLabel("high")).toMatchObject({ en: "High", tone: "danger" });
  });

  it("formats scores, shares, sizes and hours", () => {
    expect(scoreText(0.87349)).toBe("0.873");
    expect(scoreText(Number.NaN)).toBe("—");
    expect(percent(0.624)).toBe(62);
    expect(percent(1.4)).toBe(100);
    expect(percent(-1)).toBe(0);
    expect(bytesText(30)).toBe("30 B");
    expect(bytesText(2048)).toBe("2.0 KB");
    expect(hourText(22, "en")).toBe("22 UTC · 03 Almaty");
    expect(hourText(6, "ru")).toBe("06 UTC · 11 Алматы");
  });

  it("maps a 422 loc to a field name", () => {
    expect(issueField(["hour"])).toBe("hour");
    expect(issueField(["body", "limit"])).toBe("limit");
    expect(issueField([])).toBe("<body>");
  });
});

describe("byAnomaly", () => {
  const item = (score: number, at: string): ScoredRequest => ({
    request_id: `${score}-${at}`,
    at,
    score,
    band: "low",
    top_features: [],
    features: { method: "GET", route: "/api/customers", status: 200, latency_ms: 1, response_bytes: 1, role: "admin", hour: 6 },
  });

  it("puts the most anomalous first and the newest first on ties", () => {
    const sorted = byAnomaly([
      item(0.1, "2026-12-18T10:00:00Z"),
      item(0.9, "2026-12-18T09:00:00Z"),
      item(0.1, "2026-12-18T11:00:00Z"),
    ]);
    expect(sorted.map((i) => i.request_id)).toEqual([
      "0.9-2026-12-18T09:00:00Z",
      "0.1-2026-12-18T11:00:00Z",
      "0.1-2026-12-18T10:00:00Z",
    ]);
  });
});
