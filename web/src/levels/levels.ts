import type { Level, LevelRange, RangeId } from "./types";
import type { Pt } from "./pathTracker";
import { DEFAULT_CONFIG } from "../runtime/runtime";

// Paths are in steps (1 step = DEFAULT_CONFIG.stepMm). The robot starts at
// [0, 0] facing forward; a right turn makes the second number go negative.
// Keep every level within about 1.5 m each way so it fits a classroom floor.
// Three levels per range.

export const RANGES: LevelRange[] = [
  { id: "starter", name: "Starter", focus: "Driving forward and turning" },
  { id: "explorer", name: "Explorer", focus: "Spotting patterns and using repeat" },
  { id: "master", name: "Master", focus: "Longer paths with as few blocks as possible" },
];

// Every level offers a few blocks it doesn't need, so kids pick the right ones.
// Starter levels offer the 90° turns; from Explorer on, every turn block
// ("turn" = ⬅ ↖ ↗ ➡ ⬇).
const MOVES = ["move_forward", "move_backward", "turn_left", "turn_right"];
const STARTER_BLOCKS = [...MOVES, "play_song"];
const ALL_MOVES = ["move_forward", "move_backward", "turn"];
const EXPLORER_BLOCKS = [...ALL_MOVES, "play_song", "repeat_times", "wait_seconds"];
const MASTER_BLOCKS = EXPLORER_BLOCKS;

// Song ids from SONGS in blocks/blocks.ts.
const HAPPY = 0;
const BEEP_BEEP = 1;
const VICTORY = 2;

// New ideas come in one at a time: sound (level 3), a repeat you must use
// (level 5), 45° turns for diagonals (level 6), then mixes in Master.
// A diagonal step goes corner to corner on the grid (about 14 cm).
export const LEVELS: Level[] = [
  // ---- Starter ----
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

  // ---- Explorer ----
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
    title: "Ramp to the bell",
    range: "explorer",
    concept: "Diagonals",
    instructions: "Turn 45° to drive up the ramp, then play “happy” on the 🔔 at the top.",
    blocks: EXPLORER_BLOCKS,
    path: [
      [0, 0],
      [2, 0],
      [6, 4],
      [8, 4],
    ],
    soundStops: [{ at: [8, 4], song: HAPPY }],
    bonusBlocks: 7,
    hint: "Turn left 45° to face up the ramp. On a slope, count the dots corner to corner. Turn back 45° at the top.",
  },

  // ---- Master ----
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
    title: "Diamond",
    range: "master",
    concept: "Diagonals and repeat",
    instructions: "Drive around the diamond and back to the start, in 6 blocks or fewer.",
    blocks: MASTER_BLOCKS,
    path: [
      [0, 0],
      [3, 3],
      [6, 0],
      [3, -3],
      [0, 0],
    ],
    maxBlocks: 6,
    bonusBlocks: 5,
    hint: "First turn 45° to face along a side. Then every side is the same: drive, then turn 90°.",
  },
  {
    id: 9,
    title: "Mountain range",
    range: "master",
    concept: "Long patterns",
    instructions: "Climb up and down every mountain, then play “victory” at the star. You get 9 blocks.",
    blocks: MASTER_BLOCKS,
    path: [
      [0, 0],
      [2, 2],
      [4, 0],
      [6, 2],
      [8, 0],
      [10, 2],
      [12, 0],
    ],
    soundStops: [{ at: [12, 0], song: VICTORY }],
    maxBlocks: 9,
    bonusBlocks: 8,
    hint: "Find the moves for one mountain: up, over the top, down, and face forward again. Then repeat them.",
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

/** Free play's star starts 6 steps straight ahead of the start [suggested]. Kids can move it. */
export const FREE_PLAY_STAR: Pt = { x: 6 * DEFAULT_CONFIG.stepMm, y: 0 };

/** Where free play's star may go: 2 steps back to 8 ahead, 5 each side [suggested]. In mm. */
export const FREE_PLAY_AREA = {
  minX: -2 * DEFAULT_CONFIG.stepMm,
  maxX: 8 * DEFAULT_CONFIG.stepMm,
  minY: -5 * DEFAULT_CONFIG.stepMm,
  maxY: 5 * DEFAULT_CONFIG.stepMm,
};

/**
 * Keep a star the kid placed inside the free-play area, and off the start
 * (a star on the start would be reached by doing nothing). Returns null for "don't move".
 */
export function placeStar(p: Pt): Pt | null {
  const x = Math.min(FREE_PLAY_AREA.maxX, Math.max(FREE_PLAY_AREA.minX, p.x));
  const y = Math.min(FREE_PLAY_AREA.maxY, Math.max(FREE_PLAY_AREA.minY, p.y));
  if (x === 0 && y === 0) return null;
  return { x, y };
}

/** Level path in mm, in the same frame as the robot's odometry pose. */
export function pathMm(level: Level, stepMm = DEFAULT_CONFIG.stepMm): Pt[] {
  return level.path.map(([f, l]) => ({ x: f * stepMm, y: l * stepMm }));
}

export function toleranceMm(level: Level): number {
  return (level.toleranceCm ?? DEFAULT_TOLERANCE_CM) * 10;
}
