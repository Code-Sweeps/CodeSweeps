import type { VisionResult } from "./types";

// Nearest-example classifier (OVERVIEW.md, component 2). Teaching saves
// feature vectors under a variable name; recognising finds the saved vectors
// closest to a new one. There is no training step, so teaching is instant.
//
// Only vectors are kept, in this object's memory. Nothing is written anywhere.

/** Reserved label for the empty room. It must never reach the block editor. */
export const NOTHING = "__nothing__";
/** How many nearest examples vote. */
export const K = 3;
/** The winning variable needs at least this share of the votes. With K = 3, all three. */
export const THRESHOLD = 0.7;
/**
 * The nearest example must be at least this similar (cosine, -1 to 1). This is
 * what stops a single taught variable from matching everything (Risk 3). With
 * MobileNetV3 on 224 px frames, two views of one object score about 0.6 to
 * 0.9 and different objects below 0.45. Tune on the demo floor.
 */
export const MIN_SIMILARITY = 0.5;

export type Match = VisionResult & {
  /** Cosine similarity to the winner's nearest example. */
  similarity: number;
};

type Example = { label: string; vector: Float32Array };

function unit(vector: ArrayLike<number>): Float32Array {
  let sum = 0;
  for (let i = 0; i < vector.length; i++) sum += vector[i]! * vector[i]!;
  const norm = Math.sqrt(sum) || 1;
  const out = new Float32Array(vector.length);
  for (let i = 0; i < vector.length; i++) out[i] = vector[i]! / norm;
  return out;
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

export class NearestExamples {
  private examples: Example[] = [];

  /** Save a copy of `vector` under `label`. */
  add(label: string, vector: ArrayLike<number>): void {
    this.examples.push({ label, vector: unit(vector) });
  }

  remove(label: string): void {
    this.examples = this.examples.filter((e) => e.label !== label);
  }

  clear(): void {
    this.examples = [];
  }

  /** Taught variable names in the order they were first taught, without the nothing class. */
  labels(): string[] {
    const seen = new Set<string>();
    for (const e of this.examples) if (e.label !== NOTHING) seen.add(e.label);
    return [...seen];
  }

  count(label: string): number {
    return this.examples.filter((e) => e.label === label).length;
  }

  /** Similarity to the closest saved example of `label`, or -1 if it has none. */
  nearestSimilarity(label: string, vector: ArrayLike<number>): number {
    const q = unit(vector);
    let best = -1;
    for (const e of this.examples) if (e.label === label) best = Math.max(best, dot(q, e.vector));
    return best;
  }

  /** Which taught variable is this a picture of? */
  classify(vector: ArrayLike<number>): Match {
    if (this.labels().length === 0) return { variable: null, confidence: 0, similarity: 0 };
    const q = unit(vector);
    const nearest = this.examples
      .map((e) => ({ label: e.label, similarity: dot(q, e.vector) }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, K);

    // Each neighbour votes for its label. `nearest` is sorted, so the first
    // vote seen for a label is also that label's closest example.
    const votes = new Map<string, { count: number; similarity: number }>();
    for (const n of nearest) {
      const v = votes.get(n.label);
      if (v) v.count++;
      else votes.set(n.label, { count: 1, similarity: n.similarity });
    }
    let winner = nearest[0]!.label;
    for (const [label, v] of votes) {
      const w = votes.get(winner)!;
      if (v.count > w.count || (v.count === w.count && v.similarity > w.similarity)) winner = label;
    }
    const { count, similarity } = votes.get(winner)!;
    const confidence = count / nearest.length;
    const matched = winner !== NOTHING && confidence >= THRESHOLD && similarity >= MIN_SIMILARITY;
    return { variable: matched ? winner : null, confidence, similarity };
  }
}
