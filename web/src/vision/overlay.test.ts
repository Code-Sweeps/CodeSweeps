import { describe, expect, it } from "vitest";
import { runOverlay, teachOverlay } from "./overlay";
import type { FrameResult } from "./types";

const BOX = { x: 0.3, y: 0.4, w: 0.2, h: 0.3 };
const view = (v: Partial<FrameResult>): FrameResult => ({
  hands: [],
  held: null,
  sightings: [],
  prediction: { variable: null, confidence: 0 },
  capture: null,
  ...v,
});

describe("teachOverlay", () => {
  it("boxes the held object in the Teach colour, labelled with the variable being taught", () => {
    const o = teachOverlay(view({ held: { box: BOX, source: "detector", score: 0.8 } }), "water_bottle");
    expect(o.boxes).toEqual([{ ...BOX, label: "water_bottle", tone: "teach" }]);
  });

  it("labels the box plainly before a name is typed", () => {
    const o = teachOverlay(view({ held: { box: BOX, source: "hand", score: 0 } }), "");
    expect(o.boxes[0]!.label).toBe("in your hand");
  });

  it("shows the hand as points, and no box when nothing is held", () => {
    const hand = Array.from({ length: 21 }, (_, i) => ({ x: i / 21, y: 0.5 }));
    const o = teachOverlay(view({ hands: [hand] }), "apple");
    expect(o.boxes).toEqual([]);
    expect(o.points).toHaveLength(21);
  });

  it("is empty before the first frame", () => {
    expect(teachOverlay(null, "apple")).toEqual({ boxes: [], points: [] });
  });
});

describe("runOverlay", () => {
  it("boxes each taught variable in view in the Run colour, with its name and confidence", () => {
    const o = runOverlay(view({ sightings: [{ variable: "apple", confidence: 2 / 3, box: BOX }] }));
    expect(o.boxes).toEqual([{ ...BOX, label: "apple 67%", tone: "run" }]);
    expect(o.points).toEqual([]);
  });

  it("is empty when the robot sees nothing it was taught", () => {
    expect(runOverlay(view({}))).toEqual({ boxes: [], points: [] });
  });
});
