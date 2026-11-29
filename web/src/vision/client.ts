import type { Frame } from "./models";
import type { Request, Response } from "./protocol";
import type { CaptureResult, FrameResult, LabelInfo, VisionResult } from "./types";

// The page's side of the vision module: it sends the newest camera frame to
// the worker while someone is listening, and hands the answers to the Teach
// panel, the run view and the runtime.
//
// There are two cameras. Students teach at the screen, so teaching looks at
// the laptop or smartboard webcam. The robot recognises with its own eyes: the
// phone mounted on the Roomba.

/** While the capture button is held, save one picture this often. */
export const CAPTURE_EVERY_MS = 200;
/** A tap that was released before any frame arrived still takes one picture, if a frame comes this soon. */
export const TAP_GRACE_MS = 1000;
/** How often to look for a new frame. Frames that arrive during inference are skipped. */
export const TICK_MS = 60;

export type VisionStatus = "idle" | "loading" | "ready" | "error";
export type ViewMode = "teach" | "run";
/** "webcam" is the screen's own camera, for teaching. "robot" is the phone on the Roomba, for running. */
export type Camera = "webcam" | "robot";

/** The worker, or anything that answers requests the same way. */
export type Port = {
  post(req: Request, transfer: Transferable[]): void;
  onMessage: ((res: Response) => void) | null;
};

export type ClientDeps = {
  /** Start the worker. Called once, on first use. */
  connect: () => Port;
  /** The newest frame from a camera, owned by that camera's frame source. */
  latestFrame: (camera: Camera) => Frame | null;
  /** Copy a frame so it can be handed to the worker. */
  copyFrame: (frame: Frame) => Promise<Frame>;
  now?: () => number;
  /** Start calling `tick` regularly; returns a function that stops it. */
  timer?: (tick: () => void) => () => void;
};

type OkResponse = Extract<Response, { ok: true }>;
type Unsubscribe = () => void;
// Distributes over the request union, so each kind keeps its own fields.
type NewRequest = Request extends infer R ? (R extends Request ? Omit<R, "id"> : never) : never;

export class VisionClient {
  private readonly deps: Required<ClientDeps>;
  private port: Port | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (r: OkResponse) => void; reject: (e: Error) => void }>();

  private labels: LabelInfo[] = [];
  private nothing = 0;
  private _status: VisionStatus = "idle";
  private _error: string | null = null;

  private readonly predictionListeners = new Set<(p: VisionResult) => void>();
  private readonly viewListeners = { teach: new Set<(v: FrameResult) => void>(), run: new Set<(v: FrameResult) => void>() };
  private readonly captureListeners = new Set<(r: CaptureResult) => void>();
  private readonly labelListeners = new Set<() => void>();
  private readonly statusListeners = new Set<() => void>();

  /** The variable being captured, while the button is down (or a tap is waiting for its frame). */
  private capture: { name: string; lastAt: number; attempted: boolean; releasedAt: number | null } | null = null;
  private busy = false;
  private readonly lastFrame: Record<Camera, Frame | null> = { webcam: null, robot: null };
  private stopTimer: (() => void) | null = null;

  constructor(deps: ClientDeps) {
    this.deps = {
      now: () => performance.now(),
      timer: (tick) => {
        const t = setInterval(tick, TICK_MS);
        return () => clearInterval(t);
      },
      ...deps,
    };
  }

  // ------------------------------------------------------------------ state

  get status(): VisionStatus {
    return this._status;
  }

  /** Why the models could not load, when `status` is "error". */
  get error(): string | null {
    return this._error;
  }

  /** Taught variables and their picture counts. Never includes the nothing class. */
  listLabels(): LabelInfo[] {
    return this.labels;
  }

  /** How many examples of the empty room are saved. 0 means it has not been captured. */
  get nothingCount(): number {
    return this.nothing;
  }

  onLabelsChanged(cb: () => void): Unsubscribe {
    this.labelListeners.add(cb);
    return () => this.labelListeners.delete(cb);
  }

  onStatus(cb: () => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  // --------------------------------------------------------------- listening

  /** Step R3: `cb({ variable, confidence })` for each new frame, while subscribed. */
  onPrediction(cb: (p: VisionResult) => void): Unsubscribe {
    return this.listen(this.predictionListeners, cb);
  }

  /**
   * Boxes to draw on the camera. "teach" gives the hand and the held object;
   * "run" gives the taught variables in view.
   */
  onView(mode: ViewMode, cb: (view: FrameResult) => void): Unsubscribe {
    return this.listen(this.viewListeners[mode], cb);
  }

  /** The result of each capture attempt, saved or not. */
  onCapture(cb: (r: CaptureResult) => void): Unsubscribe {
    this.captureListeners.add(cb);
    return () => this.captureListeners.delete(cb);
  }

  private listen<T>(set: Set<T>, cb: T): Unsubscribe {
    set.add(cb);
    this.syncTimer();
    return () => {
      set.delete(cb);
      this.syncTimer();
    };
  }

  // ---------------------------------------------------------------- teaching

  /** The capture button went down: save a picture of the held object every CAPTURE_EVERY_MS. */
  startCapture(name: string): void {
    this.capture = { name, lastAt: -Infinity, attempted: false, releasedAt: null };
    this.syncTimer();
  }

  /** The capture button came up. A tap too quick to catch a frame still takes one picture. */
  stopCapture(): void {
    if (!this.capture) return;
    if (this.capture.attempted) this.capture = null;
    else this.capture.releasedAt ??= this.deps.now();
    this.syncTimer();
  }

  /** Step T4 for one frame: save what is in the hand as an example of `name`. Takes over the frame. */
  async addExample(name: string, frame: Frame): Promise<CaptureResult> {
    const res = await this.request(
      { type: "frame", frame, teach: true, recognise: false, capture: name, now: this.deps.now() },
      [frame],
    );
    return res.result!.capture!;
  }

  /** Learn the empty room from these frames. Takes over the frames. Returns the examples saved so far. */
  async captureNothing(frames: Frame[]): Promise<number> {
    return (await this.request({ type: "nothing", frames }, frames)).nothing;
  }

  async clearLabel(name: string): Promise<void> {
    await this.request({ type: "clearLabel", name }, []);
  }

  /** The teacher's "reset session": forget every variable and the empty room. */
  async clearAll(): Promise<void> {
    await this.request({ type: "clearAll" }, []);
  }

  /** Load the models now, instead of on first use. */
  async load(): Promise<void> {
    await this.request({ type: "load" }, []);
  }

  // -------------------------------------------------------------- frame loop

  private wants() {
    // A released tap only waits so long for its frame.
    const released = this.capture?.releasedAt ?? null;
    if (released !== null && this.deps.now() - released > TAP_GRACE_MS) this.capture = null;
    const teach = this.viewListeners.teach.size > 0 || this.capture !== null;
    const recognise = this.predictionListeners.size > 0 || this.viewListeners.run.size > 0;
    return { teach, recognise };
  }

  private syncTimer(): void {
    const { teach, recognise } = this.wants();
    if (teach || recognise) this.stopTimer ??= this.deps.timer(() => void this.tick());
    else {
      this.stopTimer?.();
      this.stopTimer = null;
    }
  }

  /** Send each camera's newest frame to the worker, unless it is still busy with the last one. */
  async tick(): Promise<void> {
    if (this.busy) return;
    const { teach, recognise } = this.wants();
    if (!teach && !recognise) {
      this.syncTimer();
      return;
    }
    this.busy = true;
    try {
      if (teach) await this.look("webcam");
      if (recognise) await this.look("robot");
    } finally {
      this.busy = false;
      this.syncTimer();
    }
  }

  /** Analyse one camera's newest frame, if it has a new one: the webcam for teaching, the robot's for running. */
  private async look(camera: Camera): Promise<void> {
    const frame = this.deps.latestFrame(camera);
    if (!frame || frame === this.lastFrame[camera]) return;
    this.lastFrame[camera] = frame;
    const teach = camera === "webcam";
    try {
      const copy = await this.deps.copyFrame(frame);
      const now = this.deps.now();
      const capture = teach ? this.capture : null;
      const due = capture !== null && now - capture.lastAt >= CAPTURE_EVERY_MS;
      if (capture && due) {
        capture.lastAt = now;
        capture.attempted = true;
        if (capture.releasedAt !== null) this.capture = null;
      }
      const res = await this.request(
        { type: "frame", frame: copy, teach, recognise: !teach, capture: due ? capture!.name : null, now },
        [copy],
      );
      const result = res.result!;
      if (teach) {
        for (const cb of this.viewListeners.teach) cb(result);
        if (result.capture) for (const cb of this.captureListeners) cb(result.capture);
      } else {
        for (const cb of this.viewListeners.run) cb(result);
        for (const cb of this.predictionListeners) cb(result.prediction);
      }
    } catch {
      // The frame was closed under us, or the worker failed. `status` has the
      // reason if it was the worker; the next tick tries the next frame.
    }
  }

  // ------------------------------------------------------------------ worker

  private request(req: NewRequest, transfer: Transferable[]): Promise<OkResponse> {
    if (!this.port) {
      this.port = this.deps.connect();
      this.port.onMessage = (res) => this.receive(res);
    }
    if (this._status === "idle" || this._status === "error") this.setStatus("loading", null);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.port!.post({ ...req, id } as Request, transfer);
    });
  }

  private receive(res: Response): void {
    const waiting = this.pending.get(res.id);
    this.pending.delete(res.id);
    if (!res.ok) {
      this.setStatus("error", res.error);
      waiting?.reject(new Error(res.error));
      return;
    }
    this.setStatus("ready", null);
    this.nothing = res.nothing;
    if (JSON.stringify(res.labels) !== JSON.stringify(this.labels)) {
      this.labels = res.labels;
      for (const cb of this.labelListeners) cb();
    }
    waiting?.resolve(res);
  }

  /** The worker crashed or never started: nothing it was asked will be answered. */
  workerFailed(message: string): void {
    this.setStatus("error", message);
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const w of waiting) w.reject(new Error(message));
  }

  private setStatus(status: VisionStatus, error: string | null): void {
    if (status === this._status && error === this._error) return;
    this._status = status;
    this._error = error;
    for (const cb of this.statusListeners) cb();
  }
}
