import { afterEach, describe, expect, it, vi } from "vitest";
import { placeHelpCard, spotFromElement } from "./elementHighlight";

describe("spotFromElement", () => {
  it("pads the element's box for the overlay hole", () => {
    const el = {
      getBoundingClientRect: () => ({ top: 10, left: 20, width: 100, height: 40 }),
    } as HTMLElement;
    expect(spotFromElement(el, 6)).toEqual({ top: 4, left: 14, width: 112, height: 52 });
  });
});

describe("placeHelpCard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("centers in the visible viewport when there is no spot", () => {
    vi.stubGlobal("visualViewport", {
      offsetTop: 0,
      offsetLeft: 0,
      width: 800,
      height: 600,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    const box = placeHelpCard(null);
    expect(box.width).toBe(360);
    expect(box.left).toBe((800 - 360) / 2);
    expect(box.top).toBe(16);
  });

  it("sits below the spot when there is room", () => {
    vi.stubGlobal("visualViewport", {
      offsetTop: 0,
      offsetLeft: 0,
      width: 1000,
      height: 800,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    const box = placeHelpCard({ top: 40, left: 100, width: 200, height: 80 });
    expect(box.top).toBe(40 + 80 + 12);
    expect(box.left + box.width).toBeLessThanOrEqual(1000 - 16);
    expect(box.left).toBeGreaterThanOrEqual(16);
  });

  it("follows a zoomed visualViewport offset", () => {
    vi.stubGlobal("visualViewport", {
      offsetTop: 50,
      offsetLeft: 30,
      width: 400,
      height: 300,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    const box = placeHelpCard(null, true);
    expect(box.left).toBe(30 + (400 - box.width) / 2);
    expect(box.top).toBe(50 + 16);
    expect(box.width).toBeLessThanOrEqual(400 - 32);
  });
});
