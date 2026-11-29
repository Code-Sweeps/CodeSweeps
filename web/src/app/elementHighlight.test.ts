import { describe, expect, it } from "vitest";
import { spotFromElement } from "./elementHighlight";

describe("spotFromElement", () => {
  it("pads the element's box for the overlay hole", () => {
    const el = {
      getBoundingClientRect: () => ({ top: 10, left: 20, width: 100, height: 40 }),
    } as HTMLElement;
    expect(spotFromElement(el, 6)).toEqual({ top: 4, left: 14, width: 112, height: 52 });
  });
});
