import type { Pose } from "../robot/fakeRobot";

// Checks a robot's pose against a level path, in mm.
// - "off": the robot drifted more than `tolerance` from the path.
// - The goal: the centre of the robot has to stop within `goalRadius` of the
//   end (the star). It is smaller than half a step, so one step short or one
//   step too far is a miss.
// - Progress only moves forward along the path, so a robot can't "cheat" by
//   jumping to a later part of the path (e.g. the end of a square, which is
//   also its start).

export type Pt = { x: number; y: number };

export type TrackState = "on" | "off";

/** How a finished run that missed the star missed it. */
export type Miss = "short" | "past";

export interface TrackUpdate {
  state: TrackState;
  /** mm along the path reached so far. */
  progress: number;
  /** Distance from the path right now, mm. */
  distance: number;
}

export class PathTracker {
  readonly points: Pt[];
  readonly tolerance: number;
  readonly goalRadius: number;
  readonly total: number;
  private readonly cum: number[]; // path length at the start of each segment
  private _progress = 0;
  private _state: TrackState = "on";

  constructor(points: Pt[], toleranceMm: number, goalRadiusMm = toleranceMm) {
    this.points = points;
    this.tolerance = toleranceMm;
    this.goalRadius = goalRadiusMm;
    this.cum = [0];
    for (let i = 1; i < points.length; i++) {
      this.cum.push(this.cum[i - 1] + dist(points[i - 1], points[i]));
    }
    this.total = this.cum[this.cum.length - 1];
  }

  get progress(): number {
    return this._progress;
  }
  get state(): TrackState {
    return this._state;
  }

  reset(): void {
    this._progress = 0;
    this._state = "on";
  }

  update(pose: Pose): TrackUpdate {
    const p = { x: pose.x, y: pose.y };
    // Only segments that start within reach of the progress so far count.
    const reach = this._progress + 2 * this.tolerance;
    let best = { d: Infinity, s: 0 };
    for (let i = 0; i < this.points.length - 1; i++) {
      if (this.cum[i] > reach) break;
      const a = this.points[i];
      const b = this.points[i + 1];
      const { d, t } = distToSegment(p, a, b);
      if (d < best.d) best = { d, s: this.cum[i] + t * dist(a, b) };
    }
    if (best.d > this.tolerance) this._state = "off";
    else if (best.s > this._progress) this._progress = Math.min(best.s, reach);
    return { state: this._state, progress: this._progress, distance: best.d };
  }

  /** True if the robot followed the path to the end and its centre is on the star. */
  reachedGoal(pose: Pose): boolean {
    if (this._state === "off") return false;
    const end = this.points[this.points.length - 1];
    return this._progress >= this.total - this.tolerance && dist(pose, end) <= this.goalRadius;
  }

  /** For a run that missed the star: did it stop before it or drive past it? */
  miss(pose: Pose): Miss {
    const n = this.points.length;
    const end = this.points[n - 1];
    if (this._progress < this.total - this.tolerance || n < 2) return "short";
    const prev = this.points[n - 2];
    // Past the star = beyond it in the direction of the last part of the path.
    const along = (pose.x - end.x) * (end.x - prev.x) + (pose.y - end.y) * (end.y - prev.y);
    return along > 0 ? "past" : "short";
  }
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distToSegment(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { d: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}
