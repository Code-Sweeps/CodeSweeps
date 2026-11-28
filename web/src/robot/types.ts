// The one interface between the runtime (blocks) and whatever drives the robot.
// The simulator, the fake robot and the real ESP32 connection all implement it,
// so the runtime never knows which one it is talking to.
//
// Mirrors the "Runtime <-> ESP32" contract in the planning doc:
//   commands:  drive(left, right) in mm/s (-500..500), stop(), sound(id)
//   telemetry: { bumpLeft, bumpRight, encLeft, encRight } at 10-20 Hz

export interface Telemetry {
  bumpLeft: boolean;
  bumpRight: boolean;
  /** Raw Roomba encoder counts, 0..65535, wrap around. */
  encLeft: number;
  encRight: number;
}

export interface Robot {
  /** Wheel speeds in mm/s, -500..500. */
  drive(left: number, right: number): void;
  stop(): void;
  /** Play a song stored on the Roomba (ids agreed with the hardware team). */
  sound(id: number): void;
  /** Subscribe to telemetry. Returns an unsubscribe function. */
  onTelemetry(cb: (t: Telemetry) => void): () => void;
}
