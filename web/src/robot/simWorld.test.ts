import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bumpersAt, resolveCollisions, ROBOT_RADIUS_MM, type World } from "./simWorld";
import { createFakeRobot } from "./fakeRobot";
import type { Telemetry } from "./types";

const R = ROBOT_RADIUS_MM;

// 2 m x 2 m arena, one box whose left face is at x = 1000.
const world: World = {
  width: 2000,
  height: 2000,
  obstacles: [{ x: 1000, y: 800, w: 200, h: 400 }],
  start: { x: 400, y: 1000, heading: 0 },
};

describe("resolveCollisions", () => {
  it("leaves a robot in open floor alone", () => {
    expect(resolveCollisions(world, 500, 500)).toEqual({ x: 500, y: 500 });
  });

  it("pushes a robot out of a box to exactly touching", () => {
    const p = resolveCollisions(world, 1000 - R + 30, 1000);
    expect(p.x).toBeCloseTo(1000 - R);
    expect(p.y).toBeCloseTo(1000);
  });

  it("keeps the robot inside the arena walls", () => {
    const p = resolveCollisions(world, -50, 1000);
    expect(p.x).toBeCloseTo(R);
  });

  it("gets a robot out even if its centre ended up inside a box", () => {
    const p = resolveCollisions(world, 1010, 1000);
    expect(p.x).toBeCloseTo(1000 - R);
  });
});

describe("bumpersAt", () => {
  const touchingBox = { x: 1000 - R, y: 1000 };

  it("presses both bumpers when the box is straight ahead", () => {
    expect(bumpersAt(world, { ...touchingBox, heading: 0 })).toEqual({ bumpLeft: true, bumpRight: true });
  });

  it("presses the left bumper when the box is ahead-left", () => {
    // Facing 45° to the right of the box: the box is on the robot's left.
    expect(bumpersAt(world, { ...touchingBox, heading: -45 })).toEqual({ bumpLeft: true, bumpRight: false });
  });

  it("presses the right bumper when the box is ahead-right", () => {
    expect(bumpersAt(world, { ...touchingBox, heading: 45 })).toEqual({ bumpLeft: false, bumpRight: true });
  });

  it("presses nothing when backed into the box (no rear bumper)", () => {
    expect(bumpersAt(world, { ...touchingBox, heading: 180 })).toEqual({ bumpLeft: false, bumpRight: false });
  });

  it("presses nothing in open floor", () => {
    expect(bumpersAt(world, { x: 500, y: 500, heading: 0 })).toEqual({ bumpLeft: false, bumpRight: false });
  });
});

describe("fake robot in a world", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts at the world's start pose", () => {
    const robot = createFakeRobot({ world });
    expect(robot.getPose()).toEqual(world.start);
    robot.dispose();
  });

  it("stops at the box and holds both bumpers down while pushing", () => {
    const robot = createFakeRobot({ world, tickMs: 50 });
    const seen: boolean[] = [];
    robot.onTelemetry((t) => seen.push(t.bumpLeft && t.bumpRight));

    robot.drive(200, 200);
    vi.advanceTimersByTime(6000); // far enough to pass through the box if it could

    expect(robot.getPose().x).toBeCloseTo(1000 - R);
    expect(robot.getBumpers()).toEqual({ left: true, right: true });
    // Several packets in a row report the bump, not just one.
    expect(seen.slice(-5)).toEqual([true, true, true, true, true]);
    robot.dispose();
  });

  it("releases the bumpers after backing away", () => {
    const robot = createFakeRobot({ world, tickMs: 50 });
    robot.drive(200, 200);
    vi.advanceTimersByTime(6000);
    robot.drive(-200, -200);
    vi.advanceTimersByTime(500);
    expect(robot.getBumpers()).toEqual({ left: false, right: false });
    robot.dispose();
  });

  it("reset goes back to the start and clears the trail", () => {
    const robot = createFakeRobot({ world, tickMs: 50 });
    robot.drive(200, 200);
    vi.advanceTimersByTime(1000);
    expect(robot.getTrail().length).toBeGreaterThan(1);
    robot.reset();
    expect(robot.getPose()).toEqual(world.start);
    expect(robot.getTrail()).toHaveLength(1);
    robot.dispose();
  });

  it("reset leaves the wheel encoders alone, like a robot carried back by hand", () => {
    const robot = createFakeRobot({ tickMs: 50 });
    const seen: Telemetry[] = [];
    robot.onTelemetry((t) => seen.push(t));
    robot.drive(200, 100);
    vi.advanceTimersByTime(1000);
    const before = seen[seen.length - 1];
    expect(before.encLeft).toBeGreaterThan(0);
    robot.reset();
    vi.advanceTimersByTime(50);
    const after = seen[seen.length - 1];
    expect([after.encLeft, after.encRight]).toEqual([before.encLeft, before.encRight]);
    robot.dispose();
  });
});
