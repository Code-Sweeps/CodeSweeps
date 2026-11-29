import type { StepPoint } from "./types";

// Teachers build a level's path from the same moves kids use:
// forward N steps, turn left, turn right. Building it this way guarantees the
// path only has 90-degree turns, so every level a teacher makes can be solved
// with the blocks.

export type Move = { kind: "forward"; steps: number } | { kind: "left" } | { kind: "right" };

/** Biggest the course may be in each direction, in steps (1 step = 10 cm). */
export const MAX_EXTENT_STEPS = 15;

// Headings as [forward, left] unit vectors: 0 = forward, 1 = left, 2 = back, 3 = right.
const DIRS: StepPoint[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** Adds a move, merging repeated forwards and cancelling a turn followed by its opposite. */
export function addMove(moves: Move[], move: Move): Move[] {
  const last = moves[moves.length - 1];
  if (move.kind === "forward" && last?.kind === "forward") {
    return [...moves.slice(0, -1), { kind: "forward", steps: last.steps + move.steps }];
  }
  if (
    (move.kind === "left" && last?.kind === "right") ||
    (move.kind === "right" && last?.kind === "left")
  ) {
    return moves.slice(0, -1);
  }
  return [...moves, move];
}

/** The path the moves trace, starting at [0, 0] facing forward. */
export function movesToPath(moves: Move[]): StepPoint[] {
  const path: StepPoint[] = [[0, 0]];
  let heading = 0;
  let pos: StepPoint = [0, 0];
  for (const m of moves) {
    if (m.kind === "left") heading = (heading + 1) % 4;
    else if (m.kind === "right") heading = (heading + 3) % 4;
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
    const steps = Math.abs(df) + Math.abs(dl);
    if (steps === 0) continue;
    const want = DIRS.findIndex(([f, l]) => f === Math.sign(df) && l === Math.sign(dl));
    if (want < 0) throw new Error("Path has a diagonal segment");
    const turn = (want - heading + 4) % 4;
    if (turn === 1) moves.push({ kind: "left" });
    else if (turn === 3) moves.push({ kind: "right" });
    else if (turn === 2) moves.push({ kind: "left" }, { kind: "left" });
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
    const n = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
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

/** Blocks needed for the straightforward solution (start block + one per move). */
export function solutionBlockCount(moves: Move[]): number {
  return 1 + moves.length;
}

/** Block types the moves use, for a level's default toolbox. */
export function blocksUsed(moves: Move[]): string[] {
  const used = new Set<string>(["move_forward"]);
  for (const m of moves) {
    if (m.kind === "left") used.add("turn_left");
    if (m.kind === "right") used.add("turn_right");
  }
  return [...used];
}

/** The straightforward solution as runtime code (used by tests). */
export function solutionCode(moves: Move[]): string {
  return moves
    .map((m) => (m.kind === "forward" ? `moveSteps(${m.steps});` : m.kind === "left" ? "turn(-1);" : "turn(1);"))
    .join(" ");
}

export function describeMove(m: Move): string {
  if (m.kind === "forward") return `Forward ${m.steps}`;
  return m.kind === "left" ? "Turn left" : "Turn right";
}
