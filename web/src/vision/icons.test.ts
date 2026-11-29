import { describe, expect, it } from "vitest";
import { iconForName, matchClassroomTarget, UNKNOWN_ICON } from "./icons";

describe("iconForName", () => {
  it("maps water_bottle to the bottle emoji", () => {
    expect(iconForName("water_bottle")).toBe("🧴");
  });

  it("maps ImageNet water bottle label", () => {
    expect(iconForName("water bottle")).toBe("🧴");
  });

  it("maps ImageNet synonym lists", () => {
    expect(iconForName("pencil box, pencil case")).toBe("✏️");
    expect(iconForName("pop bottle, soda bottle")).toBe("🧴");
  });

  it("returns the star for unknown names (default target)", () => {
    expect(iconForName("mystery_box")).toBe(UNKNOWN_ICON);
    expect(iconForName("")).toBe(UNKNOWN_ICON);
  });
});

describe("matchClassroomTarget", () => {
  it("picks a whitelist hit from top-k even if not rank 1", () => {
    const hit = matchClassroomTarget([
      { className: "banana", probability: 0.4 },
      { className: "water bottle", probability: 0.25 },
    ]);
    expect(hit?.target.id).toBe("water_bottle");
    expect(hit?.target.emoji).toBe("🧴");
  });

  it("ignores classes outside the classroom set", () => {
    expect(
      matchClassroomTarget([{ className: "sports car", probability: 0.9 }]),
    ).toBeNull();
  });
});
