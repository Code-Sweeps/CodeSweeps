/** A point in "steps" relative to where the robot starts. */
export type StepPoint = [forward: number, left: number];

export type RangeId = "starter" | "explorer" | "master";

/** A group of levels for a grade band, shown together on the homepage. */
export interface LevelRange {
  id: RangeId;
  name: string;
  grades: string;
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
  hint?: string;
  range?: RangeId;
  /** Short name of the idea the level teaches, e.g. "Loops". */
  concept?: string;
  /** True for levels a teacher made in the level maker. */
  custom?: boolean;
}
