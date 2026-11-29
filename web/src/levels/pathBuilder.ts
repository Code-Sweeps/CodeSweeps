import type { StepPoint } from "./types";

// Teachers build a level's path from the same moves kids use: forward N
// steps and turns in 45° steps. Building it this way guarantees every level a
// teacher makes can be solved with the blocks. After a 45° turn the robot
// faces a diagonal, and one step goes corner to corner on the grid.

/** `degrees`: positive = left, negative = right, a multiple of 45. */
export type Move = { kind: "forward"; steps: number } | { kind: "turn"; degrees: number };

/** Biggest the course may be in each direction, in steps (1 step = 10 cm). */
export const MAX_EXTENT_STEPS = 15;

// The 8 headings as [forward, left] grid vectors, 45° apart, turning left.
const DIRS: StepPoint[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

export const left = (degrees = 90): Move => ({ kind: "turn", degrees });
export const right = (degrees = 90): Move => ({ kind: "turn", degrees: -degrees });

/** -180..180, so two 135° lefts read as a 90° right. */
function normalise(deg: number): number {
  const d = ((deg % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

/** Adds a move, merging repeated forwards and adding up turns in a row. */
export function addMove(moves: Move[], move: Move): Move[] {
  const last = moves[moves.length - 1];
  if (move.kind === "forward" && last?.kind === "forward") {
    return [...moves.slice(0, -1), { kind: "forward", steps: last.steps + move.steps }];
  }
  if (move.kind === "turn" && last?.kind === "turn") {
    const total = normalise(last.degrees + move.degrees);
    return total === 0 ? moves.slice(0, -1) : [...moves.slice(0, -1), { kind: "turn", degrees: total }];
  }
  return [...moves, move];
}

/** The path the moves trace, starting at [0, 0] facing forward. */
export function movesToPath(moves: Move[]): StepPoint[] {
  const path: StepPoint[] = [[0, 0]];
  let heading = 0; // index into DIRS
  let pos: StepPoint = [0, 0];
  for (const m of moves) {
    if (m.kind === "turn") heading = (((heading + Math.round(m.degrees / 45)) % 8) + 8) % 8;
    else {
      const d = DIRS[heading];
      pos = [pos[0] + d[0] * m.steps, pos[1] + d[1] * m.steps];
      path.push(pos);
    }
  }
  return path;
}

/** Rebuilds the moves for an existing path (for editing a saved level). */
export function pathToMoves(path: StepPoint[]): Move[] {
  const moves: Move[] = [];
  let heading = 0;
  for (let i = 1; i < path.length; i++) {
    const df = path[i][0] - path[i - 1][0];
    const dl = path[i][1] - path[i - 1][1];
    if (df === 0 && dl === 0) continue;
    if (df !== 0 && dl !== 0 && Math.abs(df) !== Math.abs(dl)) throw new Error("Path has a segment that isn't straight or 45°");
    const steps = Math.max(Math.abs(df), Math.abs(dl));
    const want = DIRS.findIndex(([f, l]) => f === Math.sign(df) && l === Math.sign(dl));
    const turn = normalise((want - heading) * 45);
    if (turn !== 0) moves.push({ kind: "turn", degrees: turn });
    heading = want;
    moves.push({ kind: "forward", steps });
  }
  return moves;
}

export interface PathCheck {
  ok: boolean;
  problems: string[];
}

/** Problems that would make the level confusing or impossible to follow. */
export function checkPath(path: StepPoint[]): PathCheck {
  const problems: string[] = [];
  if (path.length < 2) problems.push("Add at least one forward move.");

  // Driving back over a part of the path already used can't be tracked.
  const seen = new Set<string>();
  let retrace = false;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    const step: StepPoint = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
    for (let k = 0; k < n; k++) {
      const p: StepPoint = [a[0] + step[0] * k, a[1] + step[1] * k];
      const q: StepPoint = [p[0] + step[0], p[1] + step[1]];
      const key = [p, q].map((x) => x.join(",")).sort().join("|");
      if (seen.has(key)) retrace = true;
      seen.add(key);
    }
  }
  if (retrace) problems.push("The path drives back over itself. Make it go somewhere new instead.");

  const fs = path.map((p) => p[0]);
  const ls = path.map((p) => p[1]);
  const width = Math.max(...ls) - Math.min(...ls);
  const length = Math.max(...fs) - Math.min(...fs);
  if (width > MAX_EXTENT_STEPS || length > MAX_EXTENT_STEPS) {
    problems.push(`Keep the course within ${MAX_EXTENT_STEPS} steps (${MAX_EXTENT_STEPS * 10} cm) each way so it fits the classroom.`);
  }
  return { ok: problems.length === 0, problems };
}

/** Turn blocks for one turn: 45°, 90° and 180° have a block; 135° takes 90° + 45°. */
function turnBlocks(degrees: number): number {
  return Math.abs(degrees) === 135 ? 2 : 1;
}

/** Blocks needed for the straightforward solution (start block + the moves' blocks). */
export function solutionBlockCount(moves: Move[]): number {
  return 1 + moves.reduce((n, m) => n + (m.kind === "turn" ? turnBlocks(m.degrees) : 1), 0);
}

/**
 * Block types the moves use, for a level's default toolbox: only the 90°
 * turns if that's all the path has, otherwise every turn block ("turn").
 */
export function blocksUsed(moves: Move[]): string[] {
  const used = new Set<string>(["move_forward"]);
  for (const m of moves) {
    if (m.kind !== "turn") continue;
    if (m.degrees === 90) used.add("turn_left");
    else if (m.degrees === -90) used.add("turn_right");
    else used.add("turn");
  }
  if (used.has("turn")) {
    used.delete("turn_left");
    used.delete("turn_right");
  }
  return [...used];
}

/** The straightforward solution as runtime code (used by tests). */
export function solutionCode(moves: Move[]): string {
  return moves
    .map((m) =>
      m.kind === "forward" ? `moveSteps(${m.steps});` : `turn(${m.degrees > 0 ? -1 : 1}, ${Math.abs(m.degrees)});`,
    )
    .join(" ");
}

export function describeMove(m: Move): string {
  if (m.kind === "forward") return `Forward ${m.steps}`;
  return `Turn ${m.degrees > 0 ? "left" : "right"} ${Math.abs(m.degrees)}°`;
}

/**
 * The moves as advanced-mode Python, using only the blocks kids have: a 135°
 * turn is 90° then 45°, and more than 10 steps is split into two moves.
 */
export function movesToPython(moves: Move[]): string {
  const lines: string[] = [];
  for (const m of moves) {
    if (m.kind === "forward") {
      for (let left = m.steps; left > 0; left -= 10) lines.push(`move_forward(${Math.min(10, left)})`);
      continue;
    }
    const side = m.degrees > 0 ? "turn_left" : "turn_right";
    const deg = Math.abs(m.degrees);
    if (deg === 180) lines.push("turn_around()");
    else {
      if (deg >= 90) lines.push(`${side}()`);
      if (deg % 90 === 45) lines.push(`${side}(45)`);
    }
  }
  return lines.join("\n") + "\n";
}
