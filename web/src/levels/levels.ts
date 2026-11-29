import type { Level, LevelRange, RangeId } from "./types";
import type { Pt } from "./pathTracker";
import { DEFAULT_CONFIG } from "../runtime/runtime";

// Paths are in steps (1 step = DEFAULT_CONFIG.stepMm). The robot starts at
// [0, 0] facing forward; a right turn makes the second number go negative.
// Keep every level within about 1.5 m each way so it fits a classroom floor.
// Three levels per range.

export const RANGES: LevelRange[] = [
  { id: "starter", name: "Starter", grades: "Grades K–2", focus: "Driving forward and turning" },
  { id: "explorer", name: "Explorer", grades: "Grades 2–3", focus: "Spotting patterns and using repeat" },
  { id: "master", name: "Master", grades: "Grades 3–5", focus: "Longer paths with as few blocks as possible" },
];

// Every level offers a few blocks it doesn't need, so kids pick the right ones.
const MOVES = ["move_forward", "move_backward", "turn_left", "turn_right"];
const STARTER_BLOCKS = [...MOVES, "play_song"];
const EXPLORER_BLOCKS = [...MOVES, "play_song", "repeat_times", "wait_seconds"];
const MASTER_BLOCKS = EXPLORER_BLOCKS;

// Song ids from SONGS in blocks/blocks.ts.
const HAPPY = 0;
const BEEP_BEEP = 1;
const VICTORY = 2;

// New ideas come in one at a time: sound (level 3), a repeat you must use
// (level 5), sound and repeat together (level 6), then mixes in Master.
export const LEVELS: Level[] = [
  // ---- Starter (Grades K–2) ----
  {
    id: 1,
    title: "Straight to the star",
    range: "starter",
    concept: "Moving forward",
    instructions: "Drive the robot forward to the star. Count the dots!",
    blocks: MOVES,
    path: [
      [0, 0],
      [6, 0],
    ],
    bonusBlocks: 2,
    hint: "Count the dots to the star. Do you need to turn?",
  },
  {
    id: 2,
    title: "Turn the corner",
    range: "starter",
    concept: "Turning",
    instructions: "Drive forward, turn, and keep going to the star.",
    blocks: STARTER_BLOCKS,
    path: [
      [0, 0],
      [5, 0],
      [5, -4],
    ],
    bonusBlocks: 4,
    hint: "Which way does the path bend? Left or right?",
  },
  {
    id: 3,
    title: "Ring the bell",
    range: "starter",
    concept: "Sounds",
    instructions: "Drive to the star, then play “beep beep” to ring the 🔔!",
    blocks: STARTER_BLOCKS,
    path: [
      [0, 0],
      [4, 0],
      [4, 3],
    ],
    soundStops: [{ at: [4, 3], song: BEEP_BEEP }],
    bonusBlocks: 5,
    hint: "Move, turn, move. Then put a play block at the very end.",
  },

  // ---- Explorer (Grades 2–3) ----
  {
    id: 4,
    title: "Up the stairs",
    range: "explorer",
    concept: "Patterns",
    instructions: "Climb the zigzag stairs. Can you spot the part that repeats?",
    blocks: EXPLORER_BLOCKS,
    path: [
      [0, 0],
      [3, 0],
      [3, -3],
      [6, -3],
      [6, -6],
      [9, -6],
    ],
    bonusBlocks: 7,
    hint: "forward, right, forward, left... happens twice. Then one more forward.",
  },
  {
    id: 5,
    title: "Square dance",
    range: "explorer",
    concept: "Repeat",
    instructions: "Drive around the square and back to the start. You only get 5 blocks, so you'll need a repeat!",
    blocks: EXPLORER_BLOCKS,
    path: [
      [0, 0],
      [5, 0],
      [5, -5],
      [0, -5],
      [0, 0],
    ],
    maxBlocks: 5,
    bonusBlocks: 4,
    hint: "A square has 4 sides that are all the same. What do you do on each side?",
  },
  {
    id: 6,
    title: "Bell tower",
    range: "explorer",
    concept: "Repeat and sound",
    instructions: "Climb the wall to the top, then play “happy” on the 🔔.",
    blocks: EXPLORER_BLOCKS,
    path: [
      [0, 0],
      [2, 0],
      [2, 2],
      [4, 2],
      [4, 4],
      [6, 4],
      [6, 6],
    ],
    soundStops: [{ at: [6, 6], song: HAPPY }],
    bonusBlocks: 7,
    hint: "forward, left, forward, right... How many times? The song goes after the repeat.",
  },

  // ---- Master (Grades 3–5) ----
  {
    id: 7,
    title: "Mail route",
    range: "master",
    concept: "Sounds along the way",
    instructions: "Deliver the mail! Play “beep beep” at the first 🔔 and “happy” at the second, then drive to the star.",
    blocks: MASTER_BLOCKS,
    path: [
      [0, 0],
      [4, 0],
      [4, -4],
      [8, -4],
    ],
    soundStops: [
      { at: [4, 0], song: BEEP_BEEP },
      { at: [4, -4], song: HAPPY },
    ],
    hint: "Stop on each 🔔 before you turn, and play its song there.",
  },
  {
    id: 8,
    title: "Around the block",
    range: "master",
    concept: "Repeating a bigger pattern",
    instructions: "Drive around the long rectangle and back to the start, in 7 blocks or fewer.",
    blocks: MASTER_BLOCKS,
    path: [
      [0, 0],
      [8, 0],
      [8, -4],
      [0, -4],
      [0, 0],
    ],
    maxBlocks: 7,
    bonusBlocks: 6,
    hint: "A rectangle has two long sides and two short sides. Which part happens twice?",
  },
  {
    id: 9,
    title: "Castle wall",
    range: "master",
    concept: "Long patterns",
    instructions:
      "Drive along the castle wall, up and down each tower, then play “victory” at the star. You get 12 blocks.",
    blocks: MASTER_BLOCKS,
    path: [
      [0, 0],
      [2, 0],
      [2, 2],
      [4, 2],
      [4, 0],
      [6, 0],
      [6, 2],
      [8, 2],
      [8, 0],
      [10, 0],
      [10, 2],
      [12, 2],
      [12, 0],
    ],
    soundStops: [{ at: [12, 0], song: VICTORY }],
    maxBlocks: 12,
    bonusBlocks: 11,
    hint: "Find the moves for one tower and repeat them. The song goes after the repeat.",
  },
];

export function rangeOf(id: RangeId | undefined): LevelRange | undefined {
  return RANGES.find((r) => r.id === id);
}

export const DEFAULT_TOLERANCE_CM = 15;

/**
 * The robot's centre must stop this close to the star, mm. Under half a step
 * (DEFAULT_CONFIG.stepMm = 100), so only the right number of steps wins.
 */
export const GOAL_RADIUS_MM = 40;

/** Level path in mm, in the same frame as the robot's odometry pose. */
export function pathMm(level: Level, stepMm = DEFAULT_CONFIG.stepMm): Pt[] {
  return level.path.map(([f, l]) => ({ x: f * stepMm, y: l * stepMm }));
}

export function toleranceMm(level: Level): number {
  return (level.toleranceCm ?? DEFAULT_TOLERANCE_CM) * 10;
}
