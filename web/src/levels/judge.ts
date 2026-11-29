import type { Pose } from "../robot/fakeRobot";
import { GOAL_RADIUS_MM, pathMm, toleranceMm } from "./levels";
import { PathTracker, type Pt, type TrackState } from "./pathTracker";
import type { Level } from "./types";
import { DEFAULT_CONFIG } from "../runtime/runtime";

// Judges one try at a level: the path (via PathTracker), the bell spots and the
// block limit. Same code for the play page and the tests.

/** A bell spot in mm, and whether the right song was played on it. */
export interface StopState {
  at: Pt;
  song: number;
  done: boolean;
  /** The last wrong song played on this spot, if any. */
  wrongSong?: number;
}

export type Verdict =
  | { kind: "goal" }
  | { kind: "off" }
  | { kind: "short" }
  | { kind: "past" }
  /** Reached the star, but a bell didn't get its song. */
  | { kind: "silent"; stop: number; song: number }
  /** Reached the star, but a bell got the wrong song. */
  | { kind: "wrong-song"; stop: number; song: number; played: number };

/** Null if the program fits the level's block limit, otherwise the limit. */
export function overBlockLimit(level: Level, blocks: number): number | null {
  return level.maxBlocks !== undefined && blocks > level.maxBlocks ? level.maxBlocks : null;
}

export class LevelJudge {
  readonly tracker: PathTracker;
  private _stops: StopState[];

  readonly level: Level;

  constructor(level: Level, step = DEFAULT_CONFIG.stepMm) {
    this.level = level;
    this.tracker = new PathTracker(pathMm(level, step), toleranceMm(level), GOAL_RADIUS_MM);
    this._stops = (level.soundStops ?? []).map((s) => ({
      at: { x: s.at[0] * step, y: s.at[1] * step },
      song: s.song,
      done: false,
    }));
  }

  get stops(): StopState[] {
    return this._stops;
  }

  get state(): TrackState {
    return this.tracker.state;
  }

  reset(): void {
    this.tracker.reset();
    this._stops = this._stops.map((s) => ({ at: s.at, song: s.song, done: false }));
  }

  /** Feed the robot's position during the run. */
  update(pose: Pose): TrackState {
    return this.tracker.update(pose).state;
  }

  /** A song was played with the robot at `pose`. Songs away from a bell don't matter. */
  heard(song: number, pose: Pose): void {
    this._stops = this._stops.map((s) => {
      if (Math.hypot(pose.x - s.at.x, pose.y - s.at.y) > GOAL_RADIUS_MM) return s;
      if (s.song === song) return { ...s, done: true, wrongSong: undefined };
      return s.done ? s : { ...s, wrongSong: song };
    });
  }

  /** The program finished with the robot at `pose`. */
  finish(pose: Pose): Verdict {
    if (this.tracker.state === "off") return { kind: "off" };
    if (!this.tracker.reachedGoal(pose)) return { kind: this.tracker.miss(pose) };
    const i = this._stops.findIndex((s) => !s.done);
    if (i >= 0) {
      const s = this._stops[i];
      return s.wrongSong !== undefined
        ? { kind: "wrong-song", stop: i, song: s.song, played: s.wrongSong }
        : { kind: "silent", stop: i, song: s.song };
    }
    return { kind: "goal" };
  }
}
