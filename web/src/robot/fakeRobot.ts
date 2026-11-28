import type { Robot, Telemetry } from "./types";
import { MM_PER_COUNT, WHEEL_BASE_MM } from "./encoders";

// A pretend Roomba for building and testing without hardware.
// It integrates wheel speeds into encoder counts and a pose (x, y, heading),
// so the simulator can reuse it later.

export interface Pose {
  /** mm, +x = the robot's starting "forward" */
  x: number;
  y: number;
  /** degrees, 0 = starting direction, positive = turned left */
  heading: number;
}

export interface FakeRobot extends Robot {
  getPose(): Pose;
  /** Pretend a bumper was hit (for testing "when bumped" later). */
  bump(side: "left" | "right" | "both"): void;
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
}

export function createFakeRobot(opts: FakeRobotOptions = {}): FakeRobot {
  const tickMs = opts.tickMs ?? 50;
  const speed = opts.speedFactor ?? 1;
  const log = opts.onCommand ?? (() => {});

  let left = 0;
  let right = 0;
  let encL = 0; // fractional counts, reported rounded and wrapped
  let encR = 0;
  let pose: Pose = { x: 0, y: 0, heading: 0 };
  let bumpL = false;
  let bumpR = false;
  const subs = new Set<(t: Telemetry) => void>();

  const timer = setInterval(() => {
    const dt = (tickMs / 1000) * speed;
    encL += (left * dt) / MM_PER_COUNT;
    encR += (right * dt) / MM_PER_COUNT;

    // Differential-drive kinematics.
    const v = (left + right) / 2;
    const omega = (right - left) / WHEEL_BASE_MM; // rad/s, positive = left turn
    const h = (pose.heading * Math.PI) / 180;
    pose = {
      x: pose.x + v * Math.cos(h) * dt,
      y: pose.y + v * Math.sin(h) * dt,
      heading: pose.heading + ((omega * dt) * 180) / Math.PI,
    };

    const t: Telemetry = {
      bumpLeft: bumpL,
      bumpRight: bumpR,
      encLeft: Math.round(encL) & 0xffff,
      encRight: Math.round(encR) & 0xffff,
    };
    bumpL = bumpR = false; // a bump shows up in one packet
    subs.forEach((cb) => cb(t));
  }, tickMs);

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
    },
    onTelemetry(cb) {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    getPose: () => ({ ...pose }),
    bump(side) {
      bumpL = side !== "right";
      bumpR = side !== "left";
      log(`bump ${side}`);
    },
    reset() {
      left = right = 0;
      encL = encR = 0;
      pose = { x: 0, y: 0, heading: 0 };
    },
    dispose() {
      clearInterval(timer);
      subs.clear();
    },
  };
}
