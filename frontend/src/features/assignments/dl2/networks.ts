/**
 * Forward passes of the two networks of assignment 2, in plain TypeScript. They repeat `CharCNN` and `SeqRNN` from
 * `Deep Learning/assignment2/src/a2`; networks.test.ts compares the scores with PyTorch. Nothing opens a URL:
 * the text only becomes numbers.
 */
import type { Dl2Network } from "../../../api/types";

const PAD = 0;
const UNKNOWN = 1;

export type Verdict = {
  input: string;
  /** Probability of the positive class: phishing URL or anomalous block. */
  score: number;
  alert: boolean;
  /** The input is longer than the network reads. */
  cut: boolean;
};

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

function weights(net: Dl2Network, name: string): Float32Array {
  const entry = net.weights[name];
  if (!entry) throw new Error(`the exported network has no ${name}`);
  const bytes = Uint8Array.from(atob(entry.data), (c) => c.charCodeAt(0));
  return new Float32Array(bytes.buffer);
}

function indices(net: Dl2Network, tokens: readonly string[]): number[] {
  return tokens.slice(0, net.max_len).map((t) => (Object.hasOwn(net.vocab, t) ? net.vocab[t]! : UNKNOWN));
}

/** Embedding, convolution over characters, ReLU, maximum over positions, one linear unit. */
function cnn(net: Dl2Network): (tokens: readonly string[]) => number {
  const [filters, emb, kernel] = net.weights["conv.weight"]!.shape as [number, number, number];
  const embedding = weights(net, "embedding.weight");
  const conv = weights(net, "conv.weight");
  const convBias = weights(net, "conv.bias");
  const out = weights(net, "out.weight");
  const outBias = weights(net, "out.bias")[0]!;
  return (tokens) => {
    const ids = indices(net, tokens);
    while (ids.length < net.max_len) ids.push(PAD);
    let logit = outBias;
    for (let f = 0; f < filters; f++) {
      let best = 0; // ReLU: never below zero
      for (let pos = 0; pos + kernel <= ids.length; pos++) {
        let sum = convBias[f]!;
        for (let k = 0; k < kernel; k++) {
          const row = ids[pos + k]! * emb;
          for (let e = 0; e < emb; e++) sum += embedding[row + e]! * conv[(f * emb + e) * kernel + k]!;
        }
        if (sum > best) best = sum;
      }
      logit += out[f]! * best;
    }
    return sigmoid(logit);
  };
}

/** One-layer LSTM with PyTorch's gate order (input, forget, cell, output); the last state goes to a linear unit. */
function lstm(net: Dl2Network): (tokens: readonly string[]) => number {
  const emb = net.weights["embedding.weight"]!.shape[1]!;
  const hidden = net.weights["out.weight"]!.shape[1]!;
  const embedding = weights(net, "embedding.weight");
  const fromInput = weights(net, "rnn.weight_ih_l0");
  const fromState = weights(net, "rnn.weight_hh_l0");
  const biasInput = weights(net, "rnn.bias_ih_l0");
  const biasState = weights(net, "rnn.bias_hh_l0");
  const out = weights(net, "out.weight");
  const outBias = weights(net, "out.bias")[0]!;
  return (tokens) => {
    const h = new Float64Array(hidden);
    const c = new Float64Array(hidden);
    const gates = new Float64Array(4 * hidden);
    for (const id of indices(net, tokens)) {
      for (let g = 0; g < gates.length; g++) {
        let sum = biasInput[g]! + biasState[g]!;
        for (let e = 0; e < emb; e++) sum += fromInput[g * emb + e]! * embedding[id * emb + e]!;
        for (let s = 0; s < hidden; s++) sum += fromState[g * hidden + s]! * h[s]!;
        gates[g] = sum;
      }
      for (let s = 0; s < hidden; s++) {
        c[s] = sigmoid(gates[hidden + s]!) * c[s]! + sigmoid(gates[s]!) * Math.tanh(gates[2 * hidden + s]!);
        h[s] = sigmoid(gates[3 * hidden + s]!) * Math.tanh(c[s]!);
      }
    }
    let logit = outBias;
    for (let s = 0; s < hidden; s++) logit += out[s]! * h[s]!;
    return sigmoid(logit);
  };
}

/** One entry per non-empty line, without the spaces around it. */
export function inputLines(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** "E5 E22", "E5,E22" and "[E5,E22]" all work, as in predict.py. */
export const eventTokens = (line: string): string[] => line.match(/E\d+/g) ?? [];

function run(net: Dl2Network, score: (t: readonly string[]) => number, inputs: readonly string[], split: (s: string) => string[]) {
  return inputs.map((input): Verdict => {
    const tokens = split(input);
    const value = score(tokens);
    return { input, score: value, alert: value >= net.threshold, cut: tokens.length > net.max_len };
  });
}

// Array.from splits by code point, like Python; "".split would cut an emoji in two
export const checkUrls = (net: Dl2Network, urls: readonly string[]) => run(net, cnn(net), urls, (u) => Array.from(u));
export const checkBlocks = (net: Dl2Network, blocks: readonly string[]) => run(net, lstm(net), blocks, eventTokens);
