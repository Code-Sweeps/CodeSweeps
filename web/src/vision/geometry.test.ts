import { describe, expect, it } from "vitest";
import { area, boundsOf, distToBox, expand, iou, squareAround } from "./geometry";

describe("geometry", () => {
  it("measures the overlap of two boxes as intersection over union", () => {
    const a = { x: 0, y: 0, w: 0.4, h: 0.4 };
    const b = { x: 0.2, y: 0, w: 0.4, h: 0.4 };
    expect(iou(a, b)).toBeCloseTo(0.08 / 0.24);
    expect(iou(a, { x: 0.6, y: 0.6, w: 0.2, h: 0.2 })).toBe(0);
  });

  it("measures the distance from a point to a box, zero inside it", () => {
    const b = { x: 0.2, y: 0.2, w: 0.2, h: 0.2 };
    expect(distToBox({ x: 0.3, y: 0.3 }, b)).toBe(0);
    expect(distToBox({ x: 0.5, y: 0.3 }, b)).toBeCloseTo(0.1);
    expect(distToBox({ x: 0.5, y: 0.8 }, b)).toBeCloseTo(Math.hypot(0.1, 0.4));
  });

  it("finds the box round a set of points", () => {
    const b = boundsOf([{ x: 0.2, y: 0.5 }, { x: 0.6, y: 0.1 }, { x: 0.4, y: 0.3 }]);
    expect(b.x).toBeCloseTo(0.2);
    expect(b.y).toBeCloseTo(0.1);
    expect(b.w).toBeCloseTo(0.4);
    expect(b.h).toBeCloseTo(0.4);
    expect(area(b)).toBeCloseTo(0.16);
  });

  it("grows a box about its centre and keeps it inside the frame", () => {
    const b = expand({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, 0.5);
    expect(b.x).toBeCloseTo(0.35);
    expect(b.y).toBeCloseTo(0.35);
    expect(b.w).toBeCloseTo(0.3);
    expect(b.h).toBeCloseTo(0.3);
    const edge = expand({ x: 0, y: 0.8, w: 0.2, h: 0.2 }, 0.5);
    expect(edge.x).toBe(0);
    expect(edge.y + edge.h).toBeLessThanOrEqual(1);
  });

  it("makes a square crop round a tall box", () => {
    const sq = squareAround({ x: 0.4, y: 0.2, w: 0.2, h: 0.4 }, 0);
    expect(sq.w).toBeCloseTo(0.4);
    expect(sq.h).toBeCloseTo(0.4);
    expect(sq.x + sq.w / 2).toBeCloseTo(0.5);
    expect(sq.y + sq.h / 2).toBeCloseTo(0.4);
  });

  it("slides a square crop back inside the frame instead of squashing it", () => {
    const sq = squareAround({ x: 0.8, y: 0.1, w: 0.2, h: 0.5 }, 0.2);
    expect(sq.w).toBeCloseTo(0.6);
    expect(sq.h).toBeCloseTo(0.6);
    expect(sq.x + sq.w).toBeCloseTo(1);
    expect(sq.y).toBeGreaterThanOrEqual(0);
  });

  it("never makes a square crop bigger than the frame", () => {
    expect(squareAround({ x: 0, y: 0, w: 1, h: 0.5 }, 0.3)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});
