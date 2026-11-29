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
  /** Rewind plays back this many times faster than the run. */
  rewindSpeedFactor: number;
  /**
   * Fastest wheel speed while rewinding, mm/s. The Roomba backs up blind (its
   * bumper and cliff sensors face forward), so the real robot uses a low cap.
   * [suggested] 200, to confirm with the hardware team.
   */
  rewindMaxSpeed: number;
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
  rewindSpeedFactor: 2,
  rewindMaxSpeed: 200,
};

/**
 * Near the end of every move, slow down so it doesn't overshoot. Telemetry
 * comes every 50-66 ms, so a move can only stop on a packet; at full speed
 * that overshoots a 45° turn by over a degree, and 45° levels add those up.
 */
const APPROACH_COUNTS = 60; // ~27 mm of wheel travel
const APPROACH_SCALE = 0.5; // half the move's speed
/** A rewound move this close to done (~4 mm) counts as done. */
const SETTLED_COUNTS = 10;

/** One move the robot made: wheel speeds and how far the wheels went. */
export interface Segment {
  left: number;
  right: number;
  /** Average wheel travel, encoder counts. Counts down as it is rewound. */
  counts: number;
}

interface MoveOptions {
  /** Called once when the move ends for any reason, with the counts travelled and why. */
  onEnd?: (travelled: number, reason: MoveEndReason) => void;
  /** A bump stops the whole run with this message instead of ending the move. */
  abortOnBumpMessage?: string;
  /** Wheel speeds for the last APPROACH_COUNTS of the move. */
  approach?: { left: number; right: number };
}

export type RunStatus = "idle" | "running" | "rewinding" | "finished" | "stopped" | "error";

export type MoveKind = "forward" | "backward" | "turn_left" | "turn_right";

/** Why a move ended. */
export type MoveEndReason =
  /** The encoders showed the full distance. */
  | "done"
  /** A bumper was pressed. */
  | "bump"
  /** STOP, a new Run, or the program was halted. */
  | "stop"
  /** Telemetry stopped arriving. */
  | "lost";

/** One finished move or turn of a program (not of a rewind), measured by the wheel encoders. */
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
  /** Each move or turn of a program as it ends, for run records (#59). */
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
  /**
   * Which way the program has turned the robot, in degrees (left positive).
   * On a diagonal (45°, 135°, ...) one step goes corner to corner on the grid,
   * so it is √2 steps long.
   */
  private heading = 0;
  /** Every move since the robot was last at the start, oldest first. */
  private history: Segment[] = [];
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
    this.heading = 0; // every run starts from the start, facing forward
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
    const wasActive = this._status === "running" || this._status === "rewinding";
    this.halt();
    if (wasActive) this.setStatus("stopped");
  }

  /** True when the robot has moved since it was last at the start. */
  get canRewind(): boolean {
    return this.history.some((s) => s.counts > 0);
  }

  /** A copy of the moves since the start (for tests and the grown-ups panel). */
  get moves(): Segment[] {
    return this.history.map((s) => ({ ...s }));
  }

  /** Forget the moves, e.g. after the robot was carried back to the start. */
  clearHistory(): void {
    this.history = [];
  }

  /**
   * Drive back to the start by replaying every move in reverse, newest first,
   * with the wheel speeds flipped. Status goes to "rewinding", then "idle"
   * and `onHome` is called. STOP keeps what is left, so rewinding again
   * carries on from there. A bump on the way stops with an error.
   */
  rewind(onHome?: () => void): void {
    this.halt();
    const id = ++this.runId;
    const cfg = this.config;
    this.setStatus("rewinding");

    const next = () => {
      if (id !== this.runId) return;
      const seg = this.history[this.history.length - 1];
      if (!seg) {
        this.halt();
        this.setStatus("idle");
        onHome?.();
        return;
      }
      if (seg.counts <= SETTLED_COUNTS) {
        this.history.pop();
        next();
        return;
      }
      const fastest = Math.max(Math.abs(seg.left), Math.abs(seg.right), 1);
      const scale = Math.min(cfg.rewindSpeedFactor, cfg.rewindMaxSpeed / fastest);
      const slow = Math.min(scale, APPROACH_SCALE);
      this.move(id, -seg.left * scale, -seg.right * scale, seg.counts, next, {
        approach: { left: -seg.left * slow, right: -seg.right * slow },
        abortOnBumpMessage: "The robot bumped into something on the way back.",
        onEnd: (travelled) => {
          seg.counts -= travelled;
          if (seg.counts <= SETTLED_COUNTS && this.history[this.history.length - 1] === seg) this.history.pop();
        },
      });
    };
    next();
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
        const diagonal = ((this.heading % 90) + 90) % 90 === 45;
        const stepMm = cfg.stepMm * (diagonal ? Math.SQRT2 : 1);
        const counts = mmToCounts(Math.abs(steps) * stepMm * cfg.distanceScale);
        const speed = dir * cfg.driveSpeed;
        const slow = speed * APPROACH_SCALE;
        const report = this.reporter(dir > 0 ? "forward" : "backward", counts);
        this.move(id, speed, speed, counts, done, {
          approach: { left: slow, right: slow },
          onEnd: (c, reason) => {
            this.record(speed, speed, c);
            report(c, reason);
          },
        });
      }),
    );

    interp.setProperty(
      global,
      "turn",
      interp.createAsyncFunction((dir: number, degrees: number | null, done: () => void) => {
        // dir 1 = right: left wheel forward, right wheel back. Older code
        // calls turn(dir) with no degrees, which means a quarter turn.
        const d = dir >= 0 ? 1 : -1;
        const deg = degrees == null ? cfg.turnDegrees : Number(degrees);
        this.heading -= d * deg;
        const counts = turnCounts(deg * cfg.turnScale);
        const l = d * cfg.turnSpeed;
        const slow = l * APPROACH_SCALE;
        const report = this.reporter(d > 0 ? "turn_right" : "turn_left", counts);
        this.move(id, l, -l, counts, done, {
          approach: { left: slow, right: -slow },
          onEnd: (c, reason) => {
            this.record(l, -l, c);
            report(c, reason);
          },
        });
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

  private record(left: number, right: number, counts: number): void {
    if (counts > 0) this.history.push({ left, right, counts });
  }

  /**
   * Drive at (left, right) mm/s until the average wheel travel reaches
   * `targetCounts` encoder counts, then stop and call `done`.
   */
  /** Builds the onMove report for a program move, remembering which block started it. */
  private reporter(kind: MoveKind, targetCounts: number): (travelled: number, reason: MoveEndReason) => void {
    const block = this.currentBlock;
    return (travelled, reason) =>
      this.events.onMove?.({
        kind,
        block,
        wantMm: targetCounts * MM_PER_COUNT,
        gotMm: travelled * MM_PER_COUNT,
        reason,
      });
  }

  private move(
    id: number,
    left: number,
    right: number,
    targetCounts: number,
    done: () => void,
    opts: MoveOptions = {},
  ): void {
    const cfg = this.config;
    let startL: number | null = null;
    let startR = 0;
    let travelled = 0;
    let lastStep = 0; // counts travelled between the last two packets
    let lastTelemetry = Date.now();
    let ended = false;
    /** Why the move ended; halt() (STOP, a new Run) leaves it at "stop". */
    let reason: MoveEndReason = "stop";
    let speeds = { left, right };
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const send = () => this.robot.drive(speeds.left, speeds.right);

    // Runs once, whether the move finished, failed or was stopped (halt).
    const cleanup = () => {
      if (ended) return;
      ended = true;
      if (heartbeat) clearInterval(heartbeat);
      clearInterval(watchdog);
      unsubscribe();
      this.cleanups.delete(cleanup);
      opts.onEnd?.(travelled, reason);
    };

    const finish = (why: MoveEndReason) => {
      if (ended) return;
      reason = why;
      cleanup();
      this.robot.stop();
      if (id === this.runId) done();
    };

    const unsubscribe = this.robot.onTelemetry((t: Telemetry) => {
      lastTelemetry = Date.now();
      if (startL === null) {
        // Read the start position before the wheels move, so no travel is missed.
        startL = t.encLeft;
        startR = t.encRight;
        send();
        heartbeat = setInterval(send, cfg.heartbeatMs);
        return;
      }
      const before = travelled;
      travelled =
        (Math.abs(encoderDelta(startL, t.encLeft)) + Math.abs(encoderDelta(startR, t.encRight))) / 2;
      if (travelled > before) lastStep = travelled - before;
      const bumped = t.bumpLeft || t.bumpRight;
      if (bumped && opts.abortOnBumpMessage) {
        reason = "bump";
        cleanup();
        this.fail(id, opts.abortOnBumpMessage);
        return;
      }
      // Stop now if waiting for the next packet would overshoot by more than
      // stopping here falls short (the next packet is about lastStep further).
      const arrived = travelled + lastStep / 2 >= targetCounts;
      if (arrived || (cfg.stopOnBump && bumped)) {
        finish(arrived ? "done" : "bump");
        return;
      }
      if (opts.approach && speeds !== opts.approach && targetCounts - travelled <= APPROACH_COUNTS) {
        speeds = opts.approach;
        send();
      }
    });

    const watchdog = setInterval(() => {
      if (Date.now() - lastTelemetry > cfg.telemetryTimeoutMs) {
        reason = "lost";
        cleanup();
        this.fail(id, "The robot isn't answering. Ask your teacher to check it!");
      }
    }, 250);

    this.cleanups.add(cleanup);
  }
}
