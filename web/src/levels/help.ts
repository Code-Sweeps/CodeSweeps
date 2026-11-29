import { movesToPython, pathToMoves } from "./pathBuilder";
import type { Level } from "./types";

// Help for a level that isn't going well: one more hint opens after each
// failed try, and the answer unlocks after ANSWER_AFTER_FAILS of them.

export const ANSWER_AFTER_FAILS = 3;

/** All the level's hints, gentlest first. */
export function hintsFor(level: Level): string[] {
  if (level.hints?.length) return level.hints;
  return level.hint ? [level.hint] : [];
}

/** The hints a kid can see after `fails` failed tries: one per fail. */
export function unlockedHints(level: Level, fails: number): string[] {
  return hintsFor(level).slice(0, Math.max(0, fails));
}

/** The level's answer as advanced-mode Python. Teacher-made levels: the moves along the path. */
export function answerFor(level: Level): string {
  if (level.answer) return level.answer;
  try {
    return movesToPython(pathToMoves(level.path));
  } catch {
    return "";
  }
}
