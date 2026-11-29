import Interpreter from "js-interpreter";
import type { Robot, Telemetry } from "../robot/types";
import { encoderDelta, mmToCounts, turnCounts } from "../robot/encoders";

// Runs the code generated from the blocks, one statement at a time, inside
// JS-Interpreter so STOP can halt it anywhere (even mid-loop).
// Moves are measured with the wheel encoders, per the planning doc contract.
//
// Seeing: "when I see" stacks are functions the program registers with
// onSee(). The runner decides when one fires (the same object for a few frames
// in a row) and queues it; the program runs queued stacks itself, between
// blocks, through __events(). So two stacks never drive the robot at once, and
// STOP halts everything in one place.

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
  /** How long "if I see" waits for the first camera frame before answering no, ms. */
  firstFrameMs: number;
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
  firstFrameMs: 1500,
};

/**
 * "When I see" fires once the same object has been seen this many frames in a
 * row, so one misread frame cannot send the robot off. [suggested]
 */
export const STABLE_FRAMES = 3;

/** What the vision module reports for each camera frame (OVERVIEW.md, Interfaces). */
export interface Sighting {
  variable: string | null;
  confidence: number;
}

/** Anything that reports what the robot sees: the vision module, or a fake in tests. */
export interface VisionSource {
  onPrediction(cb: (p: Sighting) => void): () => void;
}

/** Does this program use the camera at all? If not, the models are never switched on for it. */
const USES_SEEING = /\b(onSee|seesNow)\s*\(/;

// Runs inside the interpreter, ahead of the kid's program (ES5 only).
const PRELUDE = `
var __seeHandlers = {};
var __inEvent = false;
function onSee(name, fn) {
  if (!__seeHandlers[name]) { __seeHandlers[name] = []; }
  __seeHandlers[name].push(fn);
  __watch(name);
}
function __events() {
  if (__inEvent) { return; }
  var name = __nextEvent();
  if (name === null) { return; }
  __inEvent = true;
  while (name !== null) {
    var list = __seeHandlers[name] || [];
    for (var i = 0; i < list.length; i++) { list[i](); }
    name = __nextEvent();
  }
  __inEvent = false;
  __eventsDone();
}
`;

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
  private readonly vision: VisionSource | null;
  private interpreter: Interpreter | null = null;
  private runId = 0;
  private tickTimer: ReturnType<typeof setTimeout> | null = null;
  /** Cleanups for whatever async action is in flight (timers, subscriptions). */
  private cleanups = new Set<() => void>();
  private _status: RunStatus = "idle";

  // ---- seeing, reset for every run
  private stopWatching: (() => void) | null = null;
  /** Objects some "when I see" stack is waiting for. */
  private watched = new Set<string>();
  /** Objects seen, whose stacks have not run yet. */
  private queue: string[] = [];
  /** The newest frame's object, or undefined before the first frame. */
  private latest: string | null | undefined = undefined;
  private streak = 0;
  private fired = false;
  /** True while a "when I see" stack is running. */
  private inHandler = false;
  /** Ends the move or wait in progress, so a queued stack can start. */
  private interrupt: (() => void) | null = null;
  /** An "if I see" waiting for the first frame. */
  private onFirstFrame: (() => void) | null = null;

  constructor(
    robot: Robot,
    events: RuntimeEvents = {},
    config: Partial<RuntimeConfig> = {},
    vision: VisionSource | null = null,
  ) {
    this.robot = robot;
    this.events = events;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.vision = vision;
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
      this.interpreter = new Interpreter(PRELUDE + code, (interp, global) => this.installApi(interp, global, id));
    } catch (e) {
      this.setStatus("error", `Could not start the program: ${String(e)}`);
      return;
    }
    // Look through the camera only for programs that ask what the robot sees.
    if (this.vision && USES_SEEING.test(code)) {
      this.stopWatching = this.vision.onPrediction((p) => this.sees(id, p));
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
    } else if (this.watched.size > 0) {
      // The main program is done, but "when I see" stacks are still waiting.
      this.idle(id);
    } else {
      this.halt();
      this.setStatus("finished");
    }
  }

  /** Nothing to run right now: wait for a sighting, until STOP. */
  private idle(id: number): void {
    if (id !== this.runId || !this.interpreter) return;
    if (this.queue.length > 0) {
      this.interpreter.appendCode("__events();");
      this.tick(id);
    } else {
      this.events.onHighlight?.(null);
      this.tickTimer = setTimeout(() => this.idle(id), 20);
    }
  }

  /** One camera frame's result. Queues a "when I see" stack when its object has held steady. */
  private sees(id: number, p: Sighting): void {
    if (id !== this.runId) return;
    if (p.variable === this.latest) {
      this.streak++;
    } else {
      // A different object, or nothing: the old sighting is over, and can fire again later.
      this.streak = 1;
      this.fired = false;
    }
    this.latest = p.variable;
    this.onFirstFrame?.();

    const name = p.variable;
    if (name === null || this.fired || this.streak < STABLE_FRAMES || !this.watched.has(name)) return;
    this.fired = true;
    this.queue.push(name);
    // Cut the block in progress short so the robot reacts now. A stack that is
    // already running finishes first.
    if (!this.inHandler) this.interrupt?.();
  }

  private halt(): void {
    this.runId++;
    if (this.tickTimer) clearTimeout(this.tickTimer);
    this.tickTimer = null;
    this.cleanups.forEach((c) => c());
    this.cleanups.clear();
    this.stopWatching?.();
    this.stopWatching = null;
    this.watched = new Set();
    this.queue = [];
    this.latest = undefined;
    this.streak = 0;
    this.fired = false;
    this.inHandler = false;
    this.interrupt = null;
    this.onFirstFrame = null;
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
        this.after(id, Math.max(0, Number(seconds)) * 1000, done, true);
      }),
    );

    // ---- seeing (see PRELUDE for the interpreter's side)

    interp.setProperty(
      global,
      "__watch",
      interp.createNativeFunction((name: string) => {
        if (id === this.runId) this.watched.add(String(name));
      }),
    );

    interp.setProperty(
      global,
      "__nextEvent",
      interp.createNativeFunction(() => {
        const name = id === this.runId ? this.queue.shift() : undefined;
        if (name === undefined) return null;
        this.inHandler = true;
        return name;
      }),
    );

    interp.setProperty(
      global,
      "__eventsDone",
      interp.createNativeFunction(() => {
        this.inHandler = false;
      }),
    );

    // "If I see" asks about the newest frame. Right after Run there may be no
    // frame yet, so it waits for the first one instead of guessing.
    interp.setProperty(
      global,
      "seesNow",
      interp.createAsyncFunction((name: string, done: (seen: boolean) => void) => {
        const answer = () => done(this.latest === String(name));
        if (this.latest !== undefined || !this.stopWatching) {
          answer();
          return;
        }
        const finish = () => {
          cancel();
          this.cleanups.delete(cancel);
          this.onFirstFrame = null;
          if (id === this.runId) answer();
        };
        const timeout = setTimeout(finish, cfg.firstFrameMs);
        const cancel = () => clearTimeout(timeout);
        this.onFirstFrame = finish;
        this.cleanups.add(cancel);
      }),
    );
  }

  /** Call `done` after `ms`. An `interruptible` pause ends early when a "when I see" stack is waiting. */
  private after(id: number, ms: number, done: () => void, interruptible = false): void {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(t);
      this.cleanups.delete(cancel);
      if (this.interrupt === finish) this.interrupt = null;
      if (id === this.runId) done();
    };
    const t = setTimeout(finish, ms);
    const cancel = () => clearTimeout(t);
    this.cleanups.add(cancel);
    if (interruptible) this.interrupt = finish;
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
      if (this.interrupt === finish) this.interrupt = null;
      this.robot.stop();
      if (id === this.runId) done();
    };
    this.interrupt = finish;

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
