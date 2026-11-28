import type { Level } from "./types";
import type { Pt } from "./pathTracker";
import { DEFAULT_CONFIG } from "../../runtime/runtime";

// Paths are in steps (1 step = DEFAULT_CONFIG.stepMm). The robot starts at
// [0, 0] facing forward; a right turn makes the second number go negative.
// Keep every level within about 1 m x 1 m so it fits a classroom floor.

export const LEVELS: Level[] = [
  {
    id: 1,
    title: "Straight to the star",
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
    title: "Up the stairs",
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
    id: 4,
    title: "Square dance",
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
    id: 5,
    title: "Snail shell",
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
];

export const DEFAULT_TOLERANCE_CM = 15;

/** Level path in mm, in the same frame as the robot's odometry pose. */
export function pathMm(level: Level, stepMm = DEFAULT_CONFIG.stepMm): Pt[] {
  return level.path.map(([f, l]) => ({ x: f * stepMm, y: l * stepMm }));
}

export function toleranceMm(level: Level): number {
  return (level.toleranceCm ?? DEFAULT_TOLERANCE_CM) * 10;
}
