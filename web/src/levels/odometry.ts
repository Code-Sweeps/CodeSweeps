import type { Robot, Telemetry } from "../robot/types";
import { encoderDelta, MM_PER_COUNT, WHEEL_BASE_MM } from "../robot/encoders";
import type { Pose } from "../robot/fakeRobot";

// Works out where the robot is from its wheel encoders alone ("dead reckoning").
// Same code for the pretend robot and the real Roomba, so no floor markings or
// cameras are needed. Drifts a little over long runs, hence level tolerances.

export class Odometry {
  pose: Pose = { x: 0, y: 0, heading: 0 };
  private last: { l: number; r: number } | null = null;

  /**
   * The robot is on the start again. Only the pose goes back to zero: the
   * wheel counters carry on from the last reading, so a move that starts
   * before the next packet arrives is still counted in full.
   */
  reset(): void {
    this.pose = { x: 0, y: 0, heading: 0 };
  }

  /**
   * Feed one telemetry packet. `cmdLeft`/`cmdRight` are the last commanded
   * wheel speeds: if the Roomba's counters only count up, their sign tells
   * us which way each wheel actually turned.
   */
  update(t: Telemetry, cmdLeft = 0, cmdRight = 0): Pose {
    if (!this.last) {
      this.last = { l: t.encLeft, r: t.encRight };
      return this.pose;
    }
    let dl = encoderDelta(this.last.l, t.encLeft);
    let dr = encoderDelta(this.last.r, t.encRight);
    this.last = { l: t.encLeft, r: t.encRight };
    if (cmdLeft !== 0) dl = Math.abs(dl) * Math.sign(cmdLeft);
    if (cmdRight !== 0) dr = Math.abs(dr) * Math.sign(cmdRight);

    const l = dl * MM_PER_COUNT;
    const r = dr * MM_PER_COUNT;
    const d = (l + r) / 2;
    const dTheta = (r - l) / WHEEL_BASE_MM; // radians, positive = left
    const mid = (this.pose.heading * Math.PI) / 180 + dTheta / 2;
    this.pose = {
      x: this.pose.x + d * Math.cos(mid),
      y: this.pose.y + d * Math.sin(mid),
      heading: this.pose.heading + (dTheta * 180) / Math.PI,
    };
    return this.pose;
  }
}

export interface TrackedRobot extends Robot {
  readonly lastLeft: number;
  readonly lastRight: number;
  /** Hear every song played, e.g. to check bell spots. Returns an unsubscribe function. */
  onSound(cb: (id: number) => void): () => void;
}

/** Wraps a robot to remember the last wheel speeds sent (for Odometry). */
export function withCommandTracking(robot: Robot): TrackedRobot {
  let left = 0;
  let right = 0;
  const soundListeners = new Set<(id: number) => void>();
  return {
    drive(l, r) {
      left = l;
      right = r;
      robot.drive(l, r);
    },
    stop() {
      left = right = 0;
      robot.stop();
    },
    sound: (id) => {
      robot.sound(id);
      soundListeners.forEach((cb) => cb(id));
    },
    onSound(cb) {
      soundListeners.add(cb);
      return () => {
        soundListeners.delete(cb);
      };
    },
    onTelemetry: (cb) => robot.onTelemetry(cb),
    get lastLeft() {
      return left;
    },
    get lastRight() {
      return right;
    },
  };
}
