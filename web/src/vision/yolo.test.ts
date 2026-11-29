import { describe, expect, it } from "vitest";
import { filterHandheld, type YoloBox } from "./yolo";
import { CLASSROOM_TARGETS } from "./icons";

const bottle = CLASSROOM_TARGETS.find((t) => t.id === "water_bottle")!;

function box(partial: Partial<YoloBox> & Pick<YoloBox, "x1" | "y1" | "x2" | "y2">): YoloBox {
  return {
    score: 0.9,
    classId: 39,
    label: "bottle",
    target: bottle,
    ...partial,
  };
}

describe("filterHandheld", () => {
  it("keeps a mid-sized centred bottle", () => {
    const kept = filterHandheld(
      [box({ x1: 60, y1: 60, x2: 160, y2: 180 })],
      224,
      224,
    );
    expect(kept).toHaveLength(1);
  });

  it("drops a box that fills the whole frame", () => {
    const kept = filterHandheld(
      [box({ x1: 0, y1: 0, x2: 224, y2: 224, score: 0.99 })],
      224,
      224,
    );
    expect(kept).toHaveLength(0);
  });

  it("prefers a bottle overlapping a person", () => {
    const person: YoloBox = {
      x1: 40,
      y1: 20,
      x2: 200,
      y2: 220,
      score: 0.8,
      classId: 0,
      label: "person",
      target: null,
    };
    const inHands = box({ x1: 90, y1: 100, x2: 140, y2: 170, score: 0.7 });
    const far = box({ x1: 5, y1: 5, x2: 40, y2: 50, score: 0.95, classId: 39 });
    const kept = filterHandheld([person, inHands, far], 224, 224);
    expect(kept.some((b) => b === inHands || (b.x1 === 90 && b.score === 0.7))).toBe(true);
  });
});
