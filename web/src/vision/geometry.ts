import type { Box, Point } from "./types";

// Box maths in frame coordinates (0 to 1). Frames are square, so distances in
// x and y are on the same scale.

export function area(b: Box): number {
  return Math.max(0, b.w) * Math.max(0, b.h);
}

/** Intersection over union: 1 for the same box, 0 for boxes that don't touch. */
export function iou(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / (area(a) + area(b) - inter);
}

/** Distance from a point to the nearest edge of a box; 0 when the point is inside. */
export function distToBox(p: Point, b: Box): number {
  const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w));
  const dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

export function boundsOf(points: Point[]): Box {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of points) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function clampToFrame(b: Box): Box {
  const x = Math.max(0, b.x);
  const y = Math.max(0, b.y);
  return { x, y, w: Math.min(1, b.x + b.w) - x, h: Math.min(1, b.y + b.h) - y };
}

/** Grow a box about its centre by `fraction` of its size, cut off at the frame edge. */
export function expand(b: Box, fraction: number): Box {
  const dx = (b.w * fraction) / 2;
  const dy = (b.h * fraction) / 2;
  return clampToFrame({ x: b.x - dx, y: b.y - dy, w: b.w + 2 * dx, h: b.h + 2 * dy });
}

/**
 * The square crop round a box, with `pad` extra as a fraction of its longer
 * side. The image model takes square input, so cropping square keeps an
 * object's shape the same when teaching and when running. Near an edge the
 * square slides back inside the frame instead of being squashed.
 */
export function squareAround(b: Box, pad: number): Box {
  const side = Math.min(1, Math.max(b.w, b.h) * (1 + pad));
  const x = Math.min(1 - side, Math.max(0, b.x + b.w / 2 - side / 2));
  const y = Math.min(1 - side, Math.max(0, b.y + b.h / 2 - side / 2));
  return { x, y, w: side, h: side };
}
