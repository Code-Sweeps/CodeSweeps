import type { MoveReport } from "../runtime/runtime";
import type { RunStatus } from "../runtime/runtime";
import type { Pose } from "../robot/fakeRobot";
import type { Pt } from "./pathTracker";
import type { MoveResult } from "./checkpoints";

// Sends a run record over WebSocket for each thing the robot does (#59), to
// the Go recorder on the laptop (recorder/). If the recorder isn't running,
// records are dropped quietly: the app works the same without it.
//
// Privacy: records hold block ids, distances, poses, checkpoint numbers and
// vision labels. Never images or frames.

/** The recorder listens on loopback only. [suggested] port */
export const DEFAULT_RECORDER_URL = "ws://127.0.0.1:8090/runs";

export type RunEndStatus = Exclude<RunStatus, "idle" | "running"> | "off_track";

/** Every record shape, as in issue #59. */
export type RunRecordBody =
  | { type: "run_start"; level: number | null; target: "sim" | "real"; checkpoints: [number, number][] }
  | { type: "block"; from: string | null; to: string; kind: string; args: Record<string, string | number> }
  | {
      type: "move_end";
      block: string | null;
      kind: MoveReport["kind"];
      wantMm: number;
      gotMm: number;
      result: MoveResult;
      reason: MoveReport["reason"];
    }
  | { type: "checkpoint"; index: number; pose: Pose; distanceMm: number }
  | { type: "sees"; variable: string | null; confidence: number }
  | { type: "run_end"; status: RunEndStatus; reached: number[] };

export type RunRecord = RunRecordBody & {
  run: string;
  /** Order within the run, from 0. */
  seq: number;
  /** ms since Run was pressed. */
  t: number;
};

/** The parts of the browser WebSocket class we use, so tests can swap it. */
export interface RecorderSocket {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface RunRecorderOptions {
  url?: string;
  WebSocketImpl?: new (url: string) => RecorderSocket;
  /** Wait before trying the recorder again, ms. */
  retryMs?: number;
  now?: () => number;
}

const OPEN = 1;
const round = (n: number) => Math.round(n);

export class RunRecorder {
  private readonly url: string;
  private readonly WS: (new (url: string) => RecorderSocket) | undefined;
  private readonly retryMs: number;
  private readonly now: () => number;
  private sock: RecorderSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private runId: string | null = null;
  private seq = 0;
  private startedAt = 0;
  private runCount = 0;

  constructor(opts: RunRecorderOptions = {}) {
    this.url = opts.url ?? DEFAULT_RECORDER_URL;
    this.WS = opts.WebSocketImpl ?? (globalThis.WebSocket as unknown as (new (url: string) => RecorderSocket) | undefined);
    this.retryMs = opts.retryMs ?? 3000;
    this.now = opts.now ?? Date.now;
    this.open();
  }

  /** The run being recorded, or null between runs. */
  get currentRun(): string | null {
    return this.runId;
  }

  get connected(): boolean {
    return this.sock?.readyState === OPEN;
  }

  /** Start a new run. Returns its id. */
  start(level: number | null, target: "sim" | "real", checkpoints: Pt[]): string {
    this.runCount++;
    this.runId = `${this.now().toString(36)}-${this.runCount}`;
    this.seq = 0;
    this.startedAt = this.now();
    this.send({ type: "run_start", level, target, checkpoints: checkpoints.map((p) => [round(p.x), round(p.y)]) });
    return this.runId;
  }

  block(from: string | null, to: string, kind: string, args: Record<string, string | number> = {}): void {
    this.send({ type: "block", from, to, kind, args });
  }

  moveEnd(m: MoveReport, result: MoveResult): void {
    this.send({
      type: "move_end",
      block: m.block,
      kind: m.kind,
      wantMm: round(m.wantMm),
      gotMm: round(m.gotMm),
      result,
      reason: m.reason,
    });
  }

  checkpoint(index: number, pose: Pose, distanceMm: number): void {
    this.send({
      type: "checkpoint",
      index,
      pose: { x: round(pose.x), y: round(pose.y), heading: round(pose.heading) },
      distanceMm: round(distanceMm),
    });
  }

  sees(variable: string | null, confidence: number): void {
    this.send({ type: "sees", variable, confidence: Math.round(confidence * 100) / 100 });
  }

  /** End the current run. Later calls do nothing until the next start(). */
  end(status: RunEndStatus, reached: number[]): void {
    this.send({ type: "run_end", status, reached });
    this.runId = null;
  }

  dispose(): void {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    const s = this.sock;
    this.sock = null;
    s?.close();
  }

  // ---------------------------------------------------------------- internals

  private send(body: RunRecordBody): void {
    if (!this.runId) return;
    const record: RunRecord = { ...body, run: this.runId, seq: this.seq++, t: this.now() - this.startedAt };
    if (this.sock?.readyState === OPEN) this.sock.send(JSON.stringify(record));
  }

  private open(): void {
    if (this.closed || !this.WS) return;
    let s: RecorderSocket;
    try {
      s = new this.WS(this.url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.sock = s;
    s.onerror = () => {}; // a close event follows; the recorder is optional
    s.onclose = () => {
      if (this.sock !== s) return;
      this.sock = null;
      this.scheduleRetry();
    };
  }

  private scheduleRetry(): void {
    if (this.closed) return;
    this.retry = setTimeout(() => this.open(), this.retryMs);
  }
}
