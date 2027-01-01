/**
 * Both midterm baselines in plain TypeScript, as in `Deep Learning/midterm/midterm_baseline.ipynb`; detectors.test.ts
 * compares the scores with scikit-learn and PyTorch. Nothing opens an address: it is only text here.
 */
import type { MidtermModels } from "../../../api/types";

export type Models = NonNullable<MidtermModels["models"]>;
export type Score = { score: number; alarm: boolean };
export type Verdict = { input: string; host: string; tfidf: Score; mlp: Score };

const PAD = 0;
const UNKNOWN = 1;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const floats = (base64: string) => new Float32Array(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer);

/** `host_name` of the notebook: https://www.Shop.example.co.uk:443/a?b=1 -> shop.example.co.uk */
export function hostName(url: string): string {
  const [address = ""] = url.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/, 1);
  const [host = ""] = address.slice(address.lastIndexOf("@") + 1).split(":", 1);
  return host.replace(/\.+$/, "").replace(/^www\./, "");
}

/** Character fragments with sublinear TF, IDF and unit length, then one linear unit. */
function tfidf({ min_n, max_n, fragments, idf, weights, bias }: Models["tfidf"]): (host: string) => number {
  const index = new Map(fragments.split("\n").map((fragment, i) => [fragment, i]));
  const idfs = floats(idf);
  const coef = floats(weights);
  return (host) => {
    const chars = Array.from(`^${host}$`); // the start and the end are marked; by code point, like Python
    const counts = new Map<number, number>();
    for (let n = min_n; n <= max_n; n++) {
      for (let i = 0; i + n <= chars.length; i++) {
        const id = index.get(chars.slice(i, i + n).join(""));
        if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    let dot = 0;
    let squares = 0;
    for (const [id, count] of counts) {
      const value = (1 + Math.log(count)) * idfs[id]!;
      dot += value * coef[id]!;
      squares += value * value;
    }
    return sigmoid(bias + (squares > 0 ? dot / Math.sqrt(squares) : 0));
  };
}

/** One vector for each of the last `max_len` characters, aligned to the right edge, then a ReLU layer and one linear unit. */
function mlp({ chars, max_len, weights }: Models["mlp"]): (host: string) => number {
  const tensor = (name: string) => {
    const entry = weights[name];
    if (!entry) throw new Error(`the exported network has no ${name}`);
    return { size: entry.shape, values: floats(entry.data) };
  };
  const embedding = tensor("embedding.weight");
  const hidden = tensor("hidden.weight");
  const hiddenBias = tensor("hidden.bias").values;
  const out = tensor("out.weight").values;
  const outBias = tensor("out.bias").values[0]!;
  const emb = embedding.size[1]!;
  const units = hidden.size[0]!;
  return (host) => {
    const known = Array.from(host).slice(-max_len).map((c) => (Object.hasOwn(chars, c) ? chars[c]! : UNKNOWN));
    const ids = [...new Array<number>(max_len - known.length).fill(PAD), ...known];
    let logit = outBias;
    for (let u = 0; u < units; u++) {
      let sum = hiddenBias[u]!;
      for (let p = 0; p < max_len; p++) {
        for (let e = 0; e < emb; e++) sum += hidden.values[(u * max_len + p) * emb + e]! * embedding.values[ids[p]! * emb + e]!;
      }
      if (sum > 0) logit += out[u]! * sum;
    }
    return sigmoid(logit);
  };
}

/** Unpacks the weights once and returns the function that checks one address with both models. */
export function makeDetector(models: Models): (input: string) => Verdict {
  const classical = tfidf(models.tfidf);
  const neural = mlp(models.mlp);
  const judge = (score: number, threshold: number): Score => ({ score, alarm: score >= threshold });
  return (input) => {
    const host = hostName(input);
    return { input, host, tfidf: judge(classical(host), models.tfidf.threshold), mlp: judge(neural(host), models.mlp.threshold) };
  };
}
