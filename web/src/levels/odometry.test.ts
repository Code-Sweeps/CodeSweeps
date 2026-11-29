import { describe, expect, it } from "vitest";
import { Odometry } from "./odometry";
import { MM_PER_COUNT, turnCounts } from "../robot/encoders";
import type { Telemetry } from "../robot/types";

const packet = (encLeft: number, encRight: number): Telemetry => ({ bumpLeft: false, bumpRight: false, encLeft, encRight });

describe("Odometry", () => {
  it("counts wheel travel into a position and a heading", () => {
    const odo = new Odometry();
    odo.update(packet(1000, 1000));
    expect(odo.update(packet(1500, 1500)).x).toBeCloseTo(500 * MM_PER_COUNT);
    const quarter = turnCounts(90);
    expect(odo.update(packet(1500 - quarter, 1500 + quarter)).heading).toBeCloseTo(90, 0);
  });

  it("reset puts the robot on the start and keeps counting from the last reading", () => {
    const odo = new Odometry();
    odo.update(packet(1000, 1000));
    odo.update(packet(1500, 1500));
    odo.reset();
    expect(odo.pose).toEqual({ x: 0, y: 0, heading: 0 });
    // The wheels may already be turning: the next packet's travel must count.
    expect(odo.update(packet(1600, 1600)).x).toBeCloseTo(100 * MM_PER_COUNT);
  });
});
