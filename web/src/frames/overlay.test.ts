import { describe, expect, it } from "vitest";
import { mirrorOverlay } from "./overlay";

describe("mirrorOverlay", () => {
  it("flips boxes and points left to right, to sit on a mirrored camera picture", () => {
    const flipped = mirrorOverlay({
      boxes: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.4, label: "apple", tone: "teach" }],
      points: [{ x: 0.25, y: 0.5 }],
    });
    expect(flipped.boxes[0]!.x).toBeCloseTo(0.6);
    expect(flipped.boxes[0]).toMatchObject({ y: 0.2, w: 0.3, h: 0.4, label: "apple", tone: "teach" });
    expect(flipped.points).toEqual([{ x: 0.75, y: 0.5 }]);
  });

  it("is its own opposite", () => {
    const overlay = { boxes: [{ x: 0.125, y: 0.25, w: 0.25, h: 0.5, tone: "run" as const }], points: [{ x: 0.5, y: 0.5 }] };
    expect(mirrorOverlay(mirrorOverlay(overlay))).toEqual(overlay);
  });
});
