import { describe, expect, it } from "vitest";
import { centreCropRect, shouldSkipFrame } from "./crop";

describe("centreCropRect (handheld FOV)", () => {
  it("crops a tighter square from 640x480, biased downward", () => {
    const r = centreCropRect(640, 480);
    expect(r.s).toBeCloseTo(264);
    expect(r.sx).toBeCloseTo(188);
    expect(r.sy).toBeCloseTo(118.8);
  });

  it("crops a tighter square from 480x640, biased downward", () => {
    const r = centreCropRect(480, 640);
    expect(r.s).toBeCloseTo(264);
    expect(r.sx).toBeCloseTo(108);
    expect(r.sy).toBeCloseTo(206.8);
  });
});


describe("shouldSkipFrame", () => {
  it("skips when bufferedAmount is over 64 KB", () => {
    expect(shouldSkipFrame(64 * 1024 + 1)).toBe(true);
  });

  it("sends when bufferedAmount is at or under 64 KB", () => {
    expect(shouldSkipFrame(64 * 1024)).toBe(false);
    expect(shouldSkipFrame(0)).toBe(false);
  });
});
