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

export const LEVELS: Level[] = [
  // ---- Starter (Grades K–2) ----
  {
    id: 1,
    title: "Straight to the star",
    range: "starter",
    concept: "Moving forward",
    instructions: "Drive the robot forward to the star. Count the dots!",
    blocks: ["move_forward"],
    path: [
      [0, 0],
      [6, 0],
    ],
    bonusBlocks: 2,
  },
  {
    id: 2,
    title: "Turn the corner",
    range: "starter",
    concept: "Turning right",
    instructions: "Drive forward, turn, and keep going to the star.",
    blocks: ["move_forward", "turn_left", "turn_right"],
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
    title: "Round the bend",
    range: "starter",
    concept: "Turning left",
    instructions: "This time the path bends the other way. Can you follow it?",
    blocks: ["move_forward", "turn_left", "turn_right"],
    path: [
      [0, 0],
      [3, 0],
      [3, 4],
      [6, 4],
    ],
    bonusBlocks: 6,
    hint: "Left first, then right. Count the dots on each part.",
  },

  // ---- Explorer (Grades 2–3) ----
  {
    id: 4,
    title: "Up the stairs",
    range: "explorer",
    concept: "Patterns",
    instructions: "Climb the zigzag stairs. Can you spot the part that repeats?",
    blocks: ["move_forward", "turn_left", "turn_right", "repeat_times"],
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
    instructions: "Drive all the way around the square and back to the start.",
    blocks: ["move_forward", "turn_left", "turn_right", "repeat_times"],
    path: [
      [0, 0],
      [5, 0],
      [5, -5],
      [0, -5],
      [0, 0],
    ],
    bonusBlocks: 4,
    hint: "A square has 4 sides that are all the same. Try the repeat block!",
  },
  {
    id: 6,
    title: "Climbing wall",
    range: "explorer",
    concept: "Repeat a pattern",
    instructions: "Climb the wall to the left all the way to the top.",
    blocks: ["move_forward", "turn_left", "turn_right", "repeat_times"],
    path: [
      [0, 0],
      [2, 0],
      [2, 2],
      [4, 2],
      [4, 4],
      [6, 4],
      [6, 6],
    ],
    bonusBlocks: 6,
    hint: "forward, left, forward, right... How many times does it happen?",
  },

  // ---- Master (Grades 3–5) ----
  {
    id: 7,
    title: "Snail shell",
    range: "master",
    concept: "Sequencing",
    instructions: "Follow the spiral into the snail's shell, then celebrate with a song!",
    blocks: ["move_forward", "turn_left", "turn_right", "repeat_times", "play_song", "wait_seconds"],
    path: [
      [0, 0],
      [6, 0],
      [6, 5],
      [2, 5],
      [2, 2],
    ],
    bonusBlocks: 9,
  },
  {
    id: 8,
    title: "Around the block",
    range: "master",
    concept: "Repeating a bigger pattern",
    instructions: "Drive all the way around the long rectangle and back to the start.",
    blocks: ["move_forward", "turn_left", "turn_right", "repeat_times"],
    path: [
      [0, 0],
      [8, 0],
      [8, -4],
      [0, -4],
      [0, 0],
    ],
    bonusBlocks: 6,
    hint: "A rectangle has two long sides and two short sides. Which part happens twice?",
  },
  {
    id: 9,
    title: "Castle wall",
    range: "master",
    concept: "Long patterns",
    instructions: "Drive along the top of the castle wall, up and down each tower.",
    blocks: ["move_forward", "turn_left", "turn_right", "repeat_times"],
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
    bonusBlocks: 10,
    hint: "Find the moves for one tower. Then repeat them.",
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
