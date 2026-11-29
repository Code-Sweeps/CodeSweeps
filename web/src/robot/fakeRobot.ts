import type { Robot, Telemetry } from "./types";
import { MM_PER_COUNT, WHEEL_BASE_MM } from "./encoders";
import { playBrowserSong } from "./songs";
import { bumpersAt, resolveCollisions, type World } from "./simWorld";

// A pretend Roomba for building and testing without hardware.
// It integrates wheel speeds into encoder counts and a pose (x, y, heading).
// Give it a `world` and it becomes the simulator: walls and boxes stop it and
// press its bumpers, just like the real thing.

export interface Pose {
  /** mm, +x = the robot's starting "forward" */
  x: number;
  y: number;
  /** degrees, 0 = starting direction, positive = turned left */
  heading: number;
}

export interface FakeRobot extends Robot {
  getPose(): Pose;
  /** Bumpers as of the latest telemetry packet (for drawing). */
  getBumpers(): { left: boolean; right: boolean };
  /** Points the robot has driven through since the last reset, mm. */
  getTrail(): ReadonlyArray<{ x: number; y: number }>;
  /** Pretend a bumper was hit (shows up in one telemetry packet). */
  bump(side: "left" | "right" | "both"): void;
  /** Swap the arena (e.g. a new level). Also resets the robot. */
  setWorld(world: World | null): void;
  getWorld(): World | null;
  /** Stop and go back to the start pose. */
  reset(): void;
  dispose(): void;
}

export interface FakeRobotOptions {
  /** How often telemetry is sent, ms. The real robot sends 10-20 Hz. */
  tickMs?: number;
  /** Speeds time up, e.g. 10 = moves finish 10x faster (handy in tests). */
  speedFactor?: number;
  /** Called with a short description of each command that changes something. */
  onCommand?: (msg: string) => void;
  /** Arena with walls and obstacles. Without one the robot drives forever. */
  world?: World;
}

/** Record a trail point every this many mm of travel. */
const TRAIL_STEP_MM = 10;

export function createFakeRobot(opts: FakeRobotOptions = {}): FakeRobot {
  const tickMs = opts.tickMs ?? 50;
  const speed = opts.speedFactor ?? 1;
  const log = opts.onCommand ?? (() => {});

  let world: World | null = opts.world ?? null;
  const startPose = (): Pose => (world ? { ...world.start } : { x: 0, y: 0, heading: 0 });

  let left = 0;
  let right = 0;
  let encL = 0; // fractional counts, reported rounded and wrapped
  let encR = 0;
  let pose: Pose = startPose();
  let trail: { x: number; y: number }[] = [{ x: pose.x, y: pose.y }];
  let tapL = false; // one-packet bumps from bump()
  let tapR = false;
  let bumpers = { left: false, right: false };
  const subs = new Set<(t: Telemetry) => void>();

  const timer = setInterval(() => {
    const dt = (tickMs / 1000) * speed;
    // Wheels keep turning against a wall (they slip), so encoders always count.
    encL += (left * dt) / MM_PER_COUNT;
    encR += (right * dt) / MM_PER_COUNT;

    // Differential-drive kinematics.
    const v = (left + right) / 2;
    const omega = (right - left) / WHEEL_BASE_MM; // rad/s, positive = left turn
    const h = (pose.heading * Math.PI) / 180;
    let x = pose.x + v * Math.cos(h) * dt;
    let y = pose.y + v * Math.sin(h) * dt;
    const heading = pose.heading + (omega * dt * 180) / Math.PI;
    if (world) ({ x, y } = resolveCollisions(world, x, y));
    pose = { x, y, heading };

    const last = trail[trail.length - 1];
    if (Math.hypot(x - last.x, y - last.y) >= TRAIL_STEP_MM) trail.push({ x, y });

    // A bumper stays pressed for as long as the robot is touching something.
    const touch = world ? bumpersAt(world, pose) : { bumpLeft: false, bumpRight: false };
    const t: Telemetry = {
      bumpLeft: touch.bumpLeft || tapL,
      bumpRight: touch.bumpRight || tapR,
      encLeft: Math.round(encL) & 0xffff,
      encRight: Math.round(encR) & 0xffff,
    };
    tapL = tapR = false;
    bumpers = { left: t.bumpLeft, right: t.bumpRight };
    subs.forEach((cb) => cb(t));
  }, tickMs);

  // The encoder counts stay as they are, as on a real robot carried back to
  // the start: whoever is counting them (a move, the odometry) sees no jump.
  const reset = () => {
    left = right = 0;
    pose = startPose();
    trail = [{ x: pose.x, y: pose.y }];
    bumpers = { left: false, right: false };
  };

  return {
    drive(l, r) {
      l = Math.max(-500, Math.min(500, Math.round(l)));
      r = Math.max(-500, Math.min(500, Math.round(r)));
      if (l !== left || r !== right) log(`drive left=${l} right=${r}`);
      left = l;
      right = r;
    },
    stop() {
      if (left !== 0 || right !== 0) log("stop");
      left = right = 0;
    },
    sound(id) {
      log(`sound ${id}`);
      playBrowserSong(id);
    },
    onTelemetry(cb) {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    getPose: () => ({ ...pose }),
    getBumpers: () => ({ ...bumpers }),
    getTrail: () => trail,
    bump(side) {
      tapL = side !== "right";
      tapR = side !== "left";
      log(`bump ${side}`);
    },
    setWorld(w) {
      world = w;
      reset();
    },
    getWorld: () => world,
    reset,
    dispose() {
      clearInterval(timer);
      subs.clear();
    },
  };
}
