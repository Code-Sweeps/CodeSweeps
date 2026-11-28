// The simulator's world: a walled arena with box obstacles, and the collision
// maths that turns "the robot touched something" into Roomba bump sensors.
//
// Units and axes match the fake robot's pose: millimetres, +x right, +y up,
// heading in degrees with 0 = facing +x and positive = turned left (CCW).

import type { Pose } from "../robot/fakeRobot";

export interface Rect {
  x: number; // left edge, mm
  y: number; // bottom edge, mm
  w: number;
  h: number;
}

export interface World {
  /** Arena size, mm. Walls run around the outside edge. */
  width: number;
  height: number;
  obstacles: Rect[];
  /** Where the robot starts (and returns to on reset). */
  start: Pose;
}

/** Roomba 600 series is about 340 mm across. */
export const ROBOT_RADIUS_MM = 170;

/** Contact closer than this counts as touching, mm. */
const TOUCH_MM = 1;

/** Within this many degrees of straight ahead, both bumpers press. */
const BOTH_BUMPERS_DEG = 20;

export interface Contact {
  bumpLeft: boolean;
  bumpRight: boolean;
}

/** Every solid rect in the world: obstacles plus the four arena walls. */
export function solids(world: World): Rect[] {
  const t = 10_000; // walls are thick so nothing can tunnel through them
  const { width: W, height: H } = world;
  return [
    ...world.obstacles,
    { x: -t, y: -t, w: W + 2 * t, h: t }, // bottom
    { x: -t, y: H, w: W + 2 * t, h: t }, // top
    { x: -t, y: 0, w: t, h: H }, // left
    { x: W, y: 0, w: t, h: H }, // right
  ];
}

function closestPoint(r: Rect, x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(r.x, Math.min(x, r.x + r.w)),
    y: Math.max(r.y, Math.min(y, r.y + r.h)),
  };
}

/**
 * Push a robot at (x, y) out of anything it overlaps, so it slides along walls
 * instead of passing through them. Returns the corrected position.
 */
export function resolveCollisions(
  world: World,
  x: number,
  y: number,
  radius = ROBOT_RADIUS_MM,
): { x: number; y: number } {
  // A few passes handle corners where two rects push at once.
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const r of solids(world)) {
      const p = closestPoint(r, x, y);
      const dx = x - p.x;
      const dy = y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= radius) continue;
      if (dist > 1e-9) {
        const push = radius - dist;
        x += (dx / dist) * push;
        y += (dy / dist) * push;
      } else {
        // Centre is inside the rect: leave by the nearest edge.
        const exits = [
          { d: x - r.x, nx: -1, ny: 0 },
          { d: r.x + r.w - x, nx: 1, ny: 0 },
          { d: y - r.y, nx: 0, ny: -1 },
          { d: r.y + r.h - y, nx: 0, ny: 1 },
        ].sort((a, b) => a.d - b.d)[0];
        x += exits.nx * (exits.d + radius);
        y += exits.ny * (exits.d + radius);
      }
      moved = true;
    }
    if (!moved) break;
  }
  return { x, y };
}

/**
 * Which bumpers are pressed at this pose. The Roomba's bumper covers the front
 * half only, so touching something behind or beside the robot presses nothing.
 */
export function bumpersAt(world: World, pose: Pose, radius = ROBOT_RADIUS_MM): Contact {
  const contact: Contact = { bumpLeft: false, bumpRight: false };
  for (const r of solids(world)) {
    const p = closestPoint(r, pose.x, pose.y);
    const dx = p.x - pose.x;
    const dy = p.y - pose.y;
    if (Math.hypot(dx, dy) > radius + TOUCH_MM) continue;

    // Angle of the touch point relative to where the robot faces, -180..180.
    const touchDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const rel = ((((touchDeg - pose.heading) % 360) + 540) % 360) - 180;
    if (Math.abs(rel) > 90) continue; // behind the bumper

    if (Math.abs(rel) <= BOTH_BUMPERS_DEG) {
      contact.bumpLeft = contact.bumpRight = true;
    } else if (rel > 0) {
      contact.bumpLeft = true;
    } else {
      contact.bumpRight = true;
    }
  }
  return contact;
}

/** A starter arena: 3 m x 2 m with one box to bump into. */
export const DEFAULT_WORLD: World = {
  width: 3000,
  height: 2000,
  obstacles: [{ x: 1500, y: 1250, w: 300, h: 300 }],
  start: { x: 600, y: 1400, heading: 0 },
};
