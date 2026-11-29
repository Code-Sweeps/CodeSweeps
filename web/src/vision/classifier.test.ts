import { describe, expect, it } from "vitest";
import { K, MIN_SIMILARITY, NOTHING, NearestExamples, THRESHOLD } from "./classifier";

const v = (...n: number[]) => Float32Array.from(n);
// Hand-made 4-D vectors: each object lives near its own axis.
const BOTTLE = [v(1, 0.1, 0, 0), v(1, 0, 0.1, 0), v(0.9, 0.1, 0.1, 0)];
const APPLE = [v(0, 1, 0.1, 0), v(0.1, 1, 0, 0), v(0, 0.9, 0.1, 0.1)];
const ROOM = [v(0, 0, 1, 0.1), v(0, 0.1, 1, 0), v(0.1, 0, 0.9, 0.1)];

function taught(sets: Record<string, Float32Array[]>): NearestExamples {
  const c = new NearestExamples();
  for (const [label, vectors] of Object.entries(sets)) for (const x of vectors) c.add(label, x);
  return c;
}

describe("NearestExamples", () => {
  it("sees nothing before anything is taught", () => {
    const c = new NearestExamples();
    expect(c.classify(v(1, 0, 0, 0))).toMatchObject({ variable: null, confidence: 0 });
  });

  it("sees nothing when only the empty room has been captured", () => {
    const c = taught({ [NOTHING]: ROOM });
    expect(c.classify(ROOM[0]!)).toMatchObject({ variable: null, confidence: 0 });
  });

  it("recognises a taught variable from a new view of it", () => {
    const c = taught({ water_bottle: BOTTLE });
    expect(c.classify(v(0.95, 0.05, 0.05, 0))).toMatchObject({ variable: "water_bottle", confidence: 1 });
  });

  it("tells two taught variables apart", () => {
    const c = taught({ water_bottle: BOTTLE, apple: APPLE });
    expect(c.classify(v(1, 0.2, 0, 0)).variable).toBe("water_bottle");
    expect(c.classify(v(0.2, 1, 0, 0)).variable).toBe("apple");
  });

  it("returns null for the empty room once the nothing class is captured", () => {
    const c = taught({ water_bottle: BOTTLE, [NOTHING]: ROOM });
    expect(c.classify(v(0, 0, 1, 0)).variable).toBeNull();
  });

  it("returns null with the vote share when the nearest examples disagree", () => {
    const c = taught({ water_bottle: BOTTLE.slice(0, 2), apple: APPLE.slice(0, 2) });
    // Halfway between: two neighbours say one thing, one says the other.
    const r = c.classify(v(1, 0.95, 0, 0));
    expect(r.variable).toBeNull();
    expect(r.confidence).toBeCloseTo(2 / K);
    expect(r.confidence).toBeLessThan(THRESHOLD);
  });

  it("returns null for something unlike every example, even with one variable taught", () => {
    const c = taught({ water_bottle: BOTTLE });
    const r = c.classify(v(0, 0, 0, 1));
    expect(r.similarity).toBeLessThan(MIN_SIMILARITY);
    expect(r.variable).toBeNull();
  });

  it("works from fewer examples than K", () => {
    const c = taught({ apple: APPLE.slice(0, 1) });
    expect(c.classify(v(0, 1, 0, 0))).toMatchObject({ variable: "apple", confidence: 1 });
  });

  it("compares direction, not length, so brightness-scaled vectors still match", () => {
    const c = taught({ apple: APPLE });
    expect(c.classify(v(0, 50, 2, 0)).variable).toBe("apple");
  });

  it("keeps its own copy of each example", () => {
    const c = new NearestExamples();
    const x = v(0, 1, 0, 0);
    c.add("apple", x);
    x.fill(7);
    expect(c.classify(v(0, 1, 0, 0)).variable).toBe("apple");
  });

  it("lists taught variables without the nothing class", () => {
    const c = taught({ water_bottle: BOTTLE, [NOTHING]: ROOM, apple: APPLE.slice(0, 2) });
    expect(c.labels()).toEqual(["water_bottle", "apple"]);
    expect(c.count("apple")).toBe(2);
    expect(c.count(NOTHING)).toBe(3);
  });

  it("forgets a removed variable", () => {
    const c = taught({ water_bottle: BOTTLE, apple: APPLE });
    c.remove("water_bottle");
    expect(c.labels()).toEqual(["apple"]);
    expect(c.classify(BOTTLE[0]!).variable).toBeNull();
  });

  it("forgets everything on clear, including the empty room", () => {
    const c = taught({ water_bottle: BOTTLE, [NOTHING]: ROOM });
    c.clear();
    expect(c.labels()).toEqual([]);
    expect(c.count(NOTHING)).toBe(0);
  });

  it("reports how close a vector is to a variable's nearest example", () => {
    const c = taught({ apple: APPLE.slice(0, 1) });
    expect(c.nearestSimilarity("apple", APPLE[0]!)).toBeCloseTo(1);
    expect(c.nearestSimilarity("apple", v(1, 0, 0, 0))).toBeLessThan(0.2);
    expect(c.nearestSimilarity("water_bottle", v(1, 0, 0, 0))).toBe(-1);
  });
});
