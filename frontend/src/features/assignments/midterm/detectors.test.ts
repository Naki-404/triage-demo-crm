import { describe, expect, it } from "vitest";
import { hostName, makeDetector, type Models } from "./detectors";

// the file the server sends; its `checks` are addresses with the scores of scikit-learn and PyTorch
const files = import.meta.glob("../../../../../Deep Learning/artifacts/midterm/models.json", { query: "?raw", import: "default", eager: true });
const models = JSON.parse(Object.values(files)[0] as string) as Models;

describe("midterm baselines in the browser", () => {
  const detect = makeDetector(models);

  it.each(models.checks)("scores $input like Python", ({ input, host, tfidf, mlp }) => {
    const verdict = detect(input);
    expect(verdict.host).toBe(host);
    expect(verdict.tfidf.score).toBeCloseTo(tfidf, 5);
    expect(verdict.mlp.score).toBeCloseTo(mlp, 5);
    expect(verdict.tfidf.alarm).toBe(tfidf >= models.tfidf.threshold);
    expect(verdict.mlp.alarm).toBe(mlp >= models.mlp.threshold);
  });

  it("has examples of both verdicts for both models", () => {
    const verdicts = models.checks.map((c) => detect(c.input));
    expect(new Set(verdicts.map((v) => v.tfidf.alarm)).size).toBe(2);
    expect(new Set(verdicts.map((v) => v.mlp.alarm)).size).toBe(2);
  });

  it("reads the host name only", () => {
    const [bare, full] = ["shop.example.com", "HTTPS://www.Shop.example.com:8080/login?next=/pay#top"].map(detect);
    expect(full).toEqual({ ...bare, input: full!.input });
  });
});

describe("host name", () => {
  it.each([
    ["https://www.Shop.example.co.uk:443/a?b=1", "shop.example.co.uk"],
    ["  http://example.org  ", "example.org"],
    ["example.org?x=http://other.example", "example.org"],
    ["http://user:pass@shop.example.org/a", "shop.example.org"],
    ["example.org./", "example.org"],
    ["https://", ""],
  ])("%s", (url, host) => {
    expect(hostName(url)).toBe(host);
  });
});
