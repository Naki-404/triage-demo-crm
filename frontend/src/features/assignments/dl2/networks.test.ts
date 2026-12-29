import { describe, expect, it } from "vitest";
import type { Dl2Models } from "../../../api/types";
import { checkBlocks, checkUrls, eventTokens, inputLines } from "./networks";

// the file the server sends; its `checks` are inputs with the scores PyTorch gave them
const files = import.meta.glob("../../../../../Deep Learning/assignment2/artifacts/web_models.json", {
  query: "?raw",
  import: "default",
  eager: true,
});
const models = JSON.parse(Object.values(files)[0] as string) as NonNullable<Dl2Models["web_models"]>;

describe("networks in the browser", () => {
  it.each([
    ["CNN", models.url, checkUrls],
    ["LSTM", models.events, checkBlocks],
  ] as const)("%s gives the PyTorch scores", (_name, net, check) => {
    const verdicts = check(net, net.checks.map((c) => c.input));
    expect(verdicts.length).toBeGreaterThan(3);
    verdicts.forEach((v, i) => {
      const expected = net.checks[i]!.score;
      expect(v.score).toBeCloseTo(expected, 5);
      expect(v.alert).toBe(expected >= net.threshold);
    });
    expect(new Set(verdicts.map((v) => v.alert)).size).toBe(2);
  });

  it("reads only the first characters and says so", () => {
    const head = "https://www.example-library.org/".padEnd(models.url.max_len, "x");
    const [short, long] = checkUrls(models.url, [head, `${head}/login`]);
    expect(long!.score).toBe(short!.score);
    expect([short!.cut, long!.cut]).toEqual([false, true]);
  });
});

describe("input", () => {
  it("takes one entry per line", () => {
    expect(inputLines(" https://a.example \r\n\n b.example\n")).toEqual(["https://a.example", "b.example"]);
  });
  it("accepts the event formats of predict.py", () => {
    for (const s of ["E5 E22", "E5,E22", "[E5,E22]"]) expect(eventTokens(s)).toEqual(["E5", "E22"]);
    expect(eventTokens("no events")).toEqual([]);
  });
});
