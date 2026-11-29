import { describe, expect, it } from "vitest";
import {
  bestClassroomHit,
  CLASSROOM_TARGETS,
  iconForName,
  UNKNOWN_ICON,
} from "./icons";

describe("classroom targets", () => {
  it("includes common classroom objects", () => {
    const ids = CLASSROOM_TARGETS.map((t) => t.id);
    expect(ids).toContain("water_bottle");
    expect(ids).toContain("pen");
    expect(ids).toContain("laptop");
    expect(ids).toContain("eraser");
  });

  it("maps ids to emoji", () => {
    expect(iconForName("water_bottle")).toBe("🧴");
    expect(iconForName("cup")).toBe("☕");
    expect(iconForName("mystery")).toBe(UNKNOWN_ICON);
  });

  it("picks the strongest classroom ImageNet id", () => {
    const hit = bestClassroomHit([
      { imagenetId: 950, probability: 0.2 }, // orange
      { imagenetId: 898, probability: 0.55 }, // water bottle
    ]);
    expect(hit?.target.id).toBe("water_bottle");
    expect(hit?.target.emoji).toBe("🧴");
  });

  it("rejects weak scores", () => {
    expect(
      bestClassroomHit([{ imagenetId: 898, probability: 0.05 }], 0.2),
    ).toBeNull();
  });
});
