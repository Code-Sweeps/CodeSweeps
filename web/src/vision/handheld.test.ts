import { describe, expect, it } from "vitest";
import { iou } from "./geometry";
import { GRIP, HeldTracker, isOpenHand, pickHeld } from "./handheld";
import {
  APPLE_STEM,
  BALL,
  BANANA_CHILD,
  CHILD_APPLE_SHIRT,
  COFFEE,
  OPEN_PALM,
  WOMAN_CUP,
} from "./handheld.fixtures";
import type { Detection } from "./types";

const labelled = (dets: Detection[], label: string) => dets.filter((d) => d.label === label);

describe("pickHeld", () => {
  it("picks the apple in the hand, not the person holding it", () => {
    const held = pickHeld(APPLE_STEM.hands, APPLE_STEM.detections);
    expect(held?.source).toBe("detector");
    expect(held?.box).toEqual(labelled(APPLE_STEM.detections, "apple")[0]!.box);
  });

  it("uses the box whatever the detector calls it (a cup boxed as a remote)", () => {
    const held = pickHeld(COFFEE.hands, COFFEE.detections);
    expect(held?.box).toEqual(labelled(COFFEE.detections, "remote")[0]!.box);
  });

  it("ignores a scarf or tie the person is wearing", () => {
    const worn = COFFEE.detections.filter((d) => d.label !== "remote");
    expect(pickHeld(COFFEE.hands, worn)?.source).not.toBe("detector");
  });

  it("picks the cup in the hand over a higher-scoring box on the shirt", () => {
    const [onShirt, cup] = labelled(WOMAN_CUP.detections, "pizza");
    expect(onShirt!.score).toBeGreaterThan(cup!.score);
    expect(pickHeld(WOMAN_CUP.hands, WOMAN_CUP.detections)?.box).toEqual(cup!.box);
  });

  it("picks the apple held against a shirt", () => {
    const held = pickHeld(CHILD_APPLE_SHIRT.hands, CHILD_APPLE_SHIRT.detections);
    expect(held?.box).toEqual(labelled(CHILD_APPLE_SHIRT.detections, "apple")[0]!.box);
  });

  it("picks a ball held in two hands", () => {
    const held = pickHeld(BALL.hands, BALL.detections);
    expect(held?.box).toEqual(labelled(BALL.detections, "bird")[0]!.box);
  });

  it("finds nothing when there is no hand, even with objects in view", () => {
    expect(pickHeld([], APPLE_STEM.detections)).toBeNull();
  });

  it("ignores an object the hand is not touching", () => {
    const far: Detection = { label: "cup", score: 0.9, box: { x: 0.02, y: 0.02, w: 0.12, h: 0.12 } };
    const held = pickHeld(APPLE_STEM.hands, [far]);
    expect(held?.source).not.toBe("detector");
  });

  it("ignores a box far bigger than the hand, such as the table behind it", () => {
    const table: Detection = { label: "dining table", score: 0.9, box: { x: 0, y: 0, w: 1, h: 1 } };
    expect(pickHeld(APPLE_STEM.hands, [table])?.source).not.toBe("detector");
  });

  it("falls back to a box round a gripping hand when the detector sees no object", () => {
    const held = pickHeld(BANANA_CHILD.hands, BANANA_CHILD.detections);
    expect(held?.source).toBe("hand");
    for (const p of BANANA_CHILD.hands[0]!.landmarks) {
      expect(p.x).toBeGreaterThanOrEqual(held!.box.x);
      expect(p.x).toBeLessThanOrEqual(held!.box.x + held!.box.w);
      expect(p.y).toBeGreaterThanOrEqual(held!.box.y);
      expect(p.y).toBeLessThanOrEqual(held!.box.y + held!.box.h);
    }
  });

  it("finds nothing in an open, empty hand", () => {
    expect(isOpenHand(OPEN_PALM.hands[0]!)).toBe(true);
    expect(isOpenHand(BANANA_CHILD.hands[0]!)).toBe(false);
    expect(pickHeld(OPEN_PALM.hands, OPEN_PALM.detections)).toBeNull();
  });
});

describe("HeldTracker", () => {
  const apple = labelled(APPLE_STEM.detections, "apple")[0]!;

  it("keeps following the object for a moment when the hand is lost from view", () => {
    const tracker = new HeldTracker();
    expect(tracker.update(APPLE_STEM.hands, APPLE_STEM.detections, 0)?.source).toBe("detector");
    const moved: Detection = { ...apple, box: { ...apple.box, x: apple.box.x + 0.03 } };
    const held = tracker.update([], [moved], 300);
    expect(held?.box).toEqual(moved.box);
  });

  it("lets go when the hand has been gone too long", () => {
    const tracker = new HeldTracker();
    tracker.update(APPLE_STEM.hands, APPLE_STEM.detections, 0);
    expect(tracker.update([], [apple], GRIP.holdMs + 1)).toBeNull();
  });

  it("does not jump to a different object while the hand is out of view", () => {
    const tracker = new HeldTracker();
    tracker.update(APPLE_STEM.hands, APPLE_STEM.detections, 0);
    const other: Detection = { label: "cup", score: 0.9, box: { x: 0.02, y: 0.02, w: 0.2, h: 0.2 } };
    expect(iou(other.box, apple.box)).toBe(0);
    expect(tracker.update([], [other], 300)).toBeNull();
  });

  it("does not follow a person box", () => {
    const tracker = new HeldTracker();
    tracker.update(APPLE_STEM.hands, APPLE_STEM.detections, 0);
    const person: Detection = { label: "person", score: 0.9, box: apple.box };
    expect(tracker.update([], [person], 300)).toBeNull();
  });
});
