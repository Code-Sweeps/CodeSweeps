// The maths of the landing page's sweep: where the robot is at a given time,
// and how far each letter has been pulled into it. Pure functions of time and
// measured positions, so the animation can be tested without a browser.
//
// All positions are in CSS pixels, in one shared frame (the viewport).

/** Something lying on the floor that the robot vacuums up: a letter or a speck of dust. */
export interface SweepItem {
  /** Left edge at rest. */
  left: number;
  width: number;
  /** Vertical centre at rest. */
  cy: number;
}

export interface SweepLayout {
  /** Centre of the robot's body before it sets off. */
  startX: number;
  /** Centre of the robot's body once it is fully off the right edge. */
  exitX: number;
  /** Vertical centre of the robot's body. */
  cy: number;
  /** Radius of the robot's body. */
  radius: number;
  /** Left and right edges of the title the robot drives over. */
  titleLeft: number;
  titleRight: number;
}

/** How long the robot takes to cross the title once it is up to speed. */
export const CROSS_MS = 1450;
/** How long the robot takes to get up to speed from a standstill. */
export const RAMP_MS = 300;

/** The robot's cruising speed, px per ms: set so the title always takes the same time to cross. */
export function cruiseSpeed(layout: SweepLayout): number {
  return (layout.titleRight - layout.titleLeft + 2 * layout.radius) / CROSS_MS;
}

/** How long the whole drive takes, from standstill to off the screen. */
export function sweepDuration(layout: SweepLayout): number {
  const distance = Math.max(0, layout.exitX - layout.startX);
  return distance / cruiseSpeed(layout) + RAMP_MS / 2;
}

/** Centre of the robot's body `t` ms after it sets off. It speeds up, then holds a steady pace. */
export function robotX(t: number, layout: SweepLayout): number {
  const v = cruiseSpeed(layout);
  const time = Math.max(0, t);
  const travelled = time < RAMP_MS ? (v * time * time) / (2 * RAMP_MS) : v * (time - RAMP_MS / 2);
  return Math.min(layout.exitX, layout.startX + travelled);
}

/** The point under the front of the robot that things are sucked into. */
export function mouthX(robotCentreX: number, radius: number): number {
  return robotCentreX + radius * 0.55;
}

/**
 * How far an item has been pulled in, from 0 (untouched) to 1 (swallowed).
 * The pull starts while the robot is still most of a radius away, so things
 * visibly slide towards it, and ends once the mouth is a third of the way
 * across where the item used to be.
 */
export function pull(robotCentreX: number, item: SweepItem, radius: number): number {
  const front = robotCentreX + radius;
  const startFront = item.left - radius * 0.9;
  const endFront = item.left + item.width * 0.35 + radius * 0.45;
  const p = (front - startFront) / (endFront - startFront);
  return Math.min(1, Math.max(0, p));
}

export interface ItemPose {
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  /** Degrees. */
  rotate: number;
  /** True once it is inside the robot and should no longer be drawn. */
  swallowed: boolean;
}

/**
 * Where an item sits while it is being pulled in. It stretches towards the
 * robot, then squashes flat and slides under the bumper. `lean` is -1 or 1 and
 * sets which way the item tips, so neighbours don't all move alike.
 */
export function itemPose(robotCentreX: number, layout: SweepLayout, item: SweepItem, lean: number): ItemPose {
  const p = pull(robotCentreX, item, layout.radius);
  if (p <= 0) return { dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotate: 0, swallowed: false };
  const k = Math.pow(p, 1.6); // slow to start, then it rushes in, the way suction grabs things
  const arc = Math.sin(Math.PI * p);
  const centre = item.left + item.width / 2;
  return {
    dx: (mouthX(robotCentreX, layout.radius) - centre) * k,
    dy: (layout.cy - item.cy) * k,
    scaleX: 1 + 0.16 * arc - 0.85 * k,
    scaleY: 1 - 0.8 * k,
    rotate: lean * 12 * arc,
    swallowed: p >= 1,
  };
}

/** How much the robot swells as it swallows: 0 at rest, 1 mid-gulp. */
export function gulp(robotCentreX: number, layout: SweepLayout, items: SweepItem[]): number {
  let most = 0;
  for (const item of items) {
    const p = pull(robotCentreX, item, layout.radius);
    if (p > 0 && p < 1) most = Math.max(most, Math.sin(Math.PI * p));
  }
  return most;
}
