/** A point in "steps" relative to where the robot starts. */
export type StepPoint = [forward: number, left: number];

export interface Level {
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
}
