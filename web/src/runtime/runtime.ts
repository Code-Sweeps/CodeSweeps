import Interpreter from "js-interpreter";
import type { Robot, Telemetry } from "../robot/types";
import { encoderDelta, MM_PER_COUNT, mmToCounts, turnCounts } from "../robot/encoders";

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

export type MoveKind = "forward" | "backward" | "turn_left" | "turn_right";

/** Why a move ended. */
export type MoveEndReason =
  /** The encoders showed the full distance. */
  | "done"
  /** A bumper was pressed (and stopOnBump is on). */
  | "bump"
  /** STOP, a new Run, or the program was halted. */
  | "stop"
  /** Telemetry stopped arriving. */
  | "lost";

/** One finished move or turn, measured by the wheel encoders. */
export interface MoveReport {
  kind: MoveKind;
  /** The block that started the move, if known. */
  block: string | null;
  /** Average wheel travel wanted and measured, mm. */
  wantMm: number;
  gotMm: number;
  reason: MoveEndReason;
}

export interface RuntimeEvents {
  /** Block id to light up, or null to clear. */
  onHighlight?: (blockId: string | null) => void;
  onStatus?: (status: RunStatus, message?: string) => void;
  /** Each move or turn as it ends, for run records. */
  onMove?: (move: MoveReport) => void;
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
  /** The block highlighted last, so moves know which block started them. */
  private currentBlock: string | null = null;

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
    this.currentBlock = null;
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
        if (id !== this.runId) return;
        this.currentBlock = String(blockId);
        this.events.onHighlight?.(this.currentBlock);
      }),
    );

    interp.setProperty(
      global,
      "moveSteps",
      interp.createAsyncFunction((steps: number, done: () => void) => {
        const dir = Math.sign(steps) || 1;
        const counts = mmToCounts(Math.abs(steps) * cfg.stepMm * cfg.distanceScale);
        this.move(id, dir > 0 ? "forward" : "backward", dir * cfg.driveSpeed, dir * cfg.driveSpeed, counts, done);
      }),
    );

    interp.setProperty(
      global,
      "turn",
      interp.createAsyncFunction((dir: number, done: () => void) => {
        // dir 1 = right: left wheel forward, right wheel back.
        const d = dir >= 0 ? 1 : -1;
        const counts = turnCounts(cfg.turnDegrees * cfg.turnScale);
        this.move(id, d > 0 ? "turn_right" : "turn_left", d * cfg.turnSpeed, -d * cfg.turnSpeed, counts, done);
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
  private move(
    id: number,
    kind: MoveKind,
    left: number,
    right: number,
    targetCounts: number,
    done: () => void,
  ): void {
    const cfg = this.config;
    const block = this.currentBlock;
    let startL: number | null = null;
    let startR = 0;
    let travelled = 0;
    let lastTelemetry = Date.now();
    let finished = false;

    const send = () => this.robot.drive(left, right);

    // Reported exactly once, however the move ends.
    const report = (reason: MoveEndReason) => {
      if (finished) return;
      finished = true;
      this.events.onMove?.({
        kind,
        block,
        wantMm: targetCounts * MM_PER_COUNT,
        gotMm: travelled * MM_PER_COUNT,
        reason,
      });
    };

    const cleanup = () => {
      clearInterval(heartbeat);
      clearInterval(watchdog);
      unsubscribe();
      this.cleanups.delete(halted);
    };
    // Run by halt() (STOP, a new Run, an error) while the move is still going.
    const halted = () => {
      report("stop");
      cleanup();
    };

    const finish = (reason: MoveEndReason) => {
      if (finished) return;
      report(reason);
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
      travelled = (Math.abs(encoderDelta(startL, t.encLeft)) + Math.abs(encoderDelta(startR, t.encRight))) / 2;
      const bumped = t.bumpLeft || t.bumpRight;
      if (travelled >= targetCounts) finish("done");
      else if (cfg.stopOnBump && bumped) finish("bump");
    });

    const heartbeat = setInterval(send, cfg.heartbeatMs);
    const watchdog = setInterval(() => {
      if (Date.now() - lastTelemetry > cfg.telemetryTimeoutMs) {
        report("lost");
        cleanup();
        this.fail(id, "The robot isn't answering. Ask your teacher to check it!");
      }
    }, 250);

    this.cleanups.add(halted);
    send();
  }
}
