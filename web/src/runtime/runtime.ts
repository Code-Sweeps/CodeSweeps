import Interpreter from "js-interpreter";
import type { Robot, Telemetry } from "../robot/types";
import { encoderDelta, mmToCounts, turnCounts } from "../robot/encoders";

// Runs the code generated from the blocks, one statement at a time, inside
// JS-Interpreter so STOP can halt it anywhere (even mid-loop).
// Moves are measured with the wheel encoders, per the planning doc contract.

export interface RuntimeConfig {
  /** Forward/backward wheel speed, mm/s. Keep slow so the camera can react. */
  driveSpeed: number;
  /** Wheel speed while spinning in place, mm/s. */
  turnSpeed: number;
  /** 1 kid "step" in mm. */
  stepMm: number;
  /** Degrees per turn block. */
  turnDegrees: number;
  /** Re-send drive this often so the ESP32 500 ms watchdog doesn't stop us. */
  heartbeatMs: number;
  /** No telemetry for this long during a move = robot not responding. */
  telemetryTimeoutMs: number;
  /** End a move early if a bumper is hit. */
  stopOnBump: boolean;
  /** How long playSong pauses the program, ms. */
  songMs: number;
  /** Fudge factors to tune on the demo floor (1 = no change). */
  distanceScale: number;
  turnScale: number;
}

export const DEFAULT_CONFIG: RuntimeConfig = {
  driveSpeed: 150,
  turnSpeed: 100,
  stepMm: 100,
  turnDegrees: 90,
  heartbeatMs: 200,
  telemetryTimeoutMs: 1500,
  stopOnBump: true,
  songMs: 800,
  distanceScale: 1,
  turnScale: 1,
};

export type RunStatus = "idle" | "running" | "finished" | "stopped" | "error";

export interface RuntimeEvents {
  /** Block id to light up, or null to clear. */
  onHighlight?: (blockId: string | null) => void;
  onStatus?: (status: RunStatus, message?: string) => void;
}

export class ProgramRunner {
  private readonly robot: Robot;
  private readonly events: RuntimeEvents;
  private readonly config: RuntimeConfig;
  private interpreter: Interpreter | null = null;
  private runId = 0;
  private tickTimer: ReturnType<typeof setTimeout> | null = null;
  /** Cleanups for whatever async action is in flight (timers, subscriptions). */
  private cleanups = new Set<() => void>();
  private _status: RunStatus = "idle";

  constructor(robot: Robot, events: RuntimeEvents = {}, config: Partial<RuntimeConfig> = {}) {
    this.robot = robot;
    this.events = events;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  get status(): RunStatus {
    return this._status;
  }

  /** Start running generated code. Stops anything already running. */
  run(code: string): void {
    this.halt();
    if (!code.trim()) {
      this.setStatus("error", "Add blocks under “when Run is pressed” first!");
      return;
    }
    const id = ++this.runId;
    try {
      this.interpreter = new Interpreter(code, (interp, global) => this.installApi(interp, global, id));
    } catch (e) {
      this.setStatus("error", `Could not start the program: ${String(e)}`);
      return;
    }
    this.setStatus("running");
    this.tick(id);
  }

  /** The STOP button. */
  stop(): void {
    const wasRunning = this._status === "running";
    this.halt();
    if (wasRunning) this.setStatus("stopped");
  }

  // ---------------------------------------------------------------- internals

  private tick(id: number): void {
    if (id !== this.runId || !this.interpreter) return;
    let paused: boolean;
    try {
      paused = this.interpreter.run();
    } catch (e) {
      this.fail(id, `Something went wrong: ${String(e)}`);
      return;
    }
    if (id !== this.runId) return;
    if (paused) {
      // Waiting on an async block (a move, a wait). Check back shortly.
      this.tickTimer = setTimeout(() => this.tick(id), 20);
    } else {
      this.halt();
      this.setStatus("finished");
    }
  }

  private halt(): void {
    this.runId++;
    if (this.tickTimer) clearTimeout(this.tickTimer);
    this.tickTimer = null;
    this.cleanups.forEach((c) => c());
    this.cleanups.clear();
    this.interpreter = null;
    this.robot.stop();
    this.events.onHighlight?.(null);
  }

  private fail(id: number, message: string): void {
    if (id !== this.runId) return;
    this.halt();
    this.setStatus("error", message);
  }

  private setStatus(status: RunStatus, message?: string): void {
    this._status = status;
    this.events.onStatus?.(status, message);
  }

  private installApi(interp: Interpreter, global: unknown, id: number): void {
    const cfg = this.config;

    interp.setProperty(
      global,
      "highlightBlock",
      interp.createNativeFunction((blockId: string) => {
        if (id === this.runId) this.events.onHighlight?.(String(blockId));
      }),
    );

    interp.setProperty(
      global,
      "moveSteps",
      interp.createAsyncFunction((steps: number, done: () => void) => {
        const dir = Math.sign(steps) || 1;
        const counts = mmToCounts(Math.abs(steps) * cfg.stepMm * cfg.distanceScale);
        this.move(id, dir * cfg.driveSpeed, dir * cfg.driveSpeed, counts, done);
      }),
    );

    interp.setProperty(
      global,
      "turn",
      interp.createAsyncFunction((dir: number, done: () => void) => {
        // dir 1 = right: left wheel forward, right wheel back.
        const d = dir >= 0 ? 1 : -1;
        const counts = turnCounts(cfg.turnDegrees * cfg.turnScale);
        this.move(id, d * cfg.turnSpeed, -d * cfg.turnSpeed, counts, done);
      }),
    );

    interp.setProperty(
      global,
      "playSong",
      interp.createAsyncFunction((songId: number, done: () => void) => {
        this.robot.sound(Number(songId));
        this.after(id, cfg.songMs, done);
      }),
    );

    interp.setProperty(
      global,
      "wait",
      interp.createAsyncFunction((seconds: number, done: () => void) => {
        this.after(id, Math.max(0, Number(seconds)) * 1000, done);
      }),
    );
  }

  private after(id: number, ms: number, done: () => void): void {
    const t = setTimeout(() => {
      this.cleanups.delete(cancel);
      if (id === this.runId) done();
    }, ms);
    const cancel = () => clearTimeout(t);
    this.cleanups.add(cancel);
  }

  /**
   * Drive at (left, right) mm/s until the average wheel travel reaches
   * `targetCounts` encoder counts, then stop and call `done`.
   */
  private move(id: number, left: number, right: number, targetCounts: number, done: () => void): void {
    const cfg = this.config;
    let startL: number | null = null;
    let startR = 0;
    let lastTelemetry = Date.now();
    let finished = false;

    const send = () => this.robot.drive(left, right);

    const cleanup = () => {
      clearInterval(heartbeat);
      clearInterval(watchdog);
      unsubscribe();
      this.cleanups.delete(cleanup);
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      cleanup();
      this.robot.stop();
      if (id === this.runId) done();
    };

    const unsubscribe = this.robot.onTelemetry((t: Telemetry) => {
      lastTelemetry = Date.now();
      if (startL === null) {
        startL = t.encLeft;
        startR = t.encRight;
        return;
      }
      const travelled =
        (Math.abs(encoderDelta(startL, t.encLeft)) + Math.abs(encoderDelta(startR, t.encRight))) / 2;
      const bumped = t.bumpLeft || t.bumpRight;
      if (travelled >= targetCounts || (cfg.stopOnBump && bumped)) finish();
    });

    const heartbeat = setInterval(send, cfg.heartbeatMs);
    const watchdog = setInterval(() => {
      if (Date.now() - lastTelemetry > cfg.telemetryTimeoutMs) {
        cleanup();
        this.fail(id, "The robot isn't answering. Ask your teacher to check it!");
      }
    }, 250);

    this.cleanups.add(cleanup);
    send();
  }
}
