import type { Pt } from "./pathTracker";

// Checkpoints are the corners of a level's path (level.path), after the start.
// They count only in order: checkpoint 2 can't count before checkpoint 1.
//
// A checkpoint arms when the robot comes within the level's tolerance of it,
// and is reported at its closest approach: once the robot moves away again
// (by more than LEAVE_MM), or when the run ends (flush). So the pose in the
// record is where the robot really got to, not the edge of the tolerance.

/** How far past its closest point the robot must move before a checkpoint counts. [suggested] */
export const LEAVE_MM = 10;

export interface CheckpointHit<P extends Pt = Pt> {
  /** Index into the level's path (1 = the first corner after the start). */
  index: number;
  /** How far the robot was from the point at its closest, mm. */
  distanceMm: number;
  /** Where the robot was at its closest. */
  pose: P;
}

export class CheckpointTracker<P extends Pt = Pt> {
  private readonly points: Pt[];
  private readonly toleranceMm: number;
  private next = 1;
  private readonly hit: number[] = [];
  /** Closest approach to the armed checkpoint so far. */
  private best: { d: number; pose: P } | null = null;

  /** `path` in mm, starting with the start point (index 0, never reported). */
  constructor(path: Pt[], toleranceMm: number) {
    this.points = path;
    this.toleranceMm = toleranceMm;
  }

  /** Indexes reached so far, in order. */
  get reached(): number[] {
    return [...this.hit];
  }

  /** Total checkpoints on the path (not counting the start). */
  get total(): number {
    return Math.max(0, this.points.length - 1);
  }

  reset(): void {
    this.next = 1;
    this.hit.length = 0;
    this.best = null;
  }

  /** Feed the latest position; returns a checkpoint once the robot has passed it. */
  update(pose: P): CheckpointHit<P> | null {
    const p = this.points[this.next];
    if (!p) return null;
    const d = Math.hypot(pose.x - p.x, pose.y - p.y);
    if (!this.best) {
      if (d <= this.toleranceMm) this.best = { d, pose: { ...pose } };
      return null;
    }
    if (d < this.best.d) {
      this.best = { d, pose: { ...pose } };
      return null;
    }
    if (d > this.best.d + LEAVE_MM) return this.count();
    return null;
  }

  /** The run ended: count the armed checkpoint, if the robot stopped near it. */
  flush(): CheckpointHit<P> | null {
    return this.best ? this.count() : null;
  }

  private count(): CheckpointHit<P> {
    const best = this.best!;
    const hit = { index: this.next, distanceMm: Math.round(best.d), pose: best.pose };
    this.hit.push(this.next);
    this.next++;
    this.best = null;
    return hit;
  }
}

export type MoveResult = "on_target" | "short" | "past";

/** A move is on target within `toleranceMm`, otherwise short or past. */
export function moveResult(wantMm: number, gotMm: number, toleranceMm: number): MoveResult {
  if (Math.abs(gotMm - wantMm) <= toleranceMm) return "on_target";
  return gotMm < wantMm ? "short" : "past";
}
