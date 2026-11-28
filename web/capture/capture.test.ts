import { describe, expect, it } from "vitest";
import { centreCropRect, shouldSkipFrame } from "./crop";

describe("centreCropRect", () => {
  it("crops 640x480 to a centred 480 square", () => {
    expect(centreCropRect(640, 480)).toEqual({ sx: 80, sy: 0, s: 480 });
  });

  it("crops 480x640 to a centred 480 square", () => {
    expect(centreCropRect(480, 640)).toEqual({ sx: 0, sy: 80, s: 480 });
  });

  it("crops 1280x720 to a centred 720 square", () => {
    expect(centreCropRect(1280, 720)).toEqual({ sx: 280, sy: 0, s: 720 });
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
