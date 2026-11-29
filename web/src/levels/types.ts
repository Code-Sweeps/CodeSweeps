/** A point in "steps" relative to where the robot starts. */
export type StepPoint = [forward: number, left: number];

/** A bell on the map: the robot has to stop on it and play this song. */
export interface SoundStop {
  at: StepPoint;
  /** Song id, as in SONGS (blocks/blocks.ts). */
  song: number;
}

export type RangeId = "starter" | "explorer" | "master";

/** A difficulty band of levels (Starter, Explorer, Master), shown together on the homepage. */
export interface LevelRange {
  id: RangeId;
  name: string;
  /** One line on what kids practise in this range. */
  focus: string;
}

export interface Level {
  /** Built-in levels use 1-99; teacher-made levels use larger ids. */
  id: number;
  title: string;
  instructions: string;
  /** Block types allowed in the toolbox (the start block is always included). */
  blocks: string[];
  /**
   * The path the robot must follow, in steps. The robot starts at [0, 0]
   * facing "forward" (+first number). Positive second number = to its left.
   */
  path: StepPoint[];
  /** How far off the path the robot may drift before failing, in cm. */
  toleranceCm?: number;
  /** Bonus star for solving it with this many blocks or fewer. */
  bonusBlocks?: number;
  /**
   * A must, not a bonus: the program may use at most this many blocks
   * (the start block counts). Set it so only a repeat fits.
   */
  maxBlocks?: number;
  /** bell spots, in the order the path reaches them. */
  soundStops?: SoundStop[];
  /** One hint (teacher-made levels). Built-in levels use `hints`. */
  hint?: string;
  /** Hints from a gentle nudge to nearly the answer; one more opens after each failed try. */
  hints?: string[];
  /**
   * The answer, in advanced-mode Python (4-space indents). Shown as blocks
   * after 3 failed tries. Teacher-made levels get one worked out from the path.
   */
  answer?: string;
  range?: RangeId;
  /** Short name of the idea the level teaches, e.g. "Loops". */
  concept?: string;
  /** True for levels a teacher made in the level maker. */
  custom?: boolean;
}
