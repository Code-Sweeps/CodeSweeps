import { describe, expect, it } from "vitest";
import { iconForName } from "./icons";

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
    expect(iconForName("mystery_box")).toBe("⭐");
    expect(iconForName("")).toBe("⭐");
  });
});
