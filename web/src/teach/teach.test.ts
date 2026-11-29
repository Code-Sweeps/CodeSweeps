import { describe, expect, it } from "vitest";
import { MAX_NAME_LENGTH, checkName, normaliseName } from "./validate";

describe("normaliseName", () => {
  it("turns spaces into underscores as the kid types", () => {
    expect(normaliseName("water bottle")).toBe("water_bottle");
    expect(normaliseName("water ")).toBe("water_");
  });

  it("lower-cases and drops anything but letters, digits and underscores", () => {
    expect(normaliseName("My Apple #2!")).toBe("my_apple_2");
    expect(normaliseName("teddy-bear")).toBe("teddy_bear");
  });

  it("never starts with an underscore or doubles one", () => {
    expect(normaliseName("  red   ball")).toBe("red_ball");
    expect(normaliseName("__nothing__")).toBe("nothing_");
  });

  it("stops at the longest allowed name", () => {
    expect(normaliseName("a".repeat(40))).toHaveLength(MAX_NAME_LENGTH);
  });
});

describe("checkName", () => {
  it("accepts a plain name", () => {
    expect(checkName("water_bottle")).toEqual({ ok: true, name: "water_bottle" });
  });

  it("drops an underscore left at the end", () => {
    expect(checkName("water_")).toEqual({ ok: true, name: "water" });
  });

  it("asks for a name when the field is empty", () => {
    expect(checkName("")).toMatchObject({ ok: false });
    expect(checkName("_")).toMatchObject({ ok: false });
  });

  it("rejects the robot's own word for an empty room", () => {
    expect(checkName("nothing")).toMatchObject({ ok: false });
    expect(checkName(normaliseName("__nothing__"))).toMatchObject({ ok: false });
  });

  it("needs at least one letter", () => {
    expect(checkName("123")).toMatchObject({ ok: false });
  });
});
