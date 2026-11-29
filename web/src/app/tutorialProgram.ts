// The help slideshow's mini floor: where a short block program takes the robot.
// Kept apart from TutorialPreview.tsx so that file only exports a component.

export const COLS = 5;
export const ROWS = 4;
// Inset from the edge so the robot isn't clipped by overflow:hidden.
const START = { col: 2, row: 3, dir: 0 };
const STEP: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export type Cmd = "forward" | "left" | "right";
export type Robot = { col: number; row: number; dir: number; spin: number };

/** Run the blocks from the start square; a move off the floor is skipped. */
export function applyProgram(cmds: Cmd[]): { robot: Robot; trail: { col: number; row: number }[] } {
  let col = START.col;
  let row = START.row;
  let dir = START.dir;
  let spin = 0;
  const trail = [{ col, row }];
  for (const cmd of cmds) {
    if (cmd === "left" || cmd === "right") {
      const turn = cmd === "left" ? -1 : 1;
      dir = (dir + turn + 4) % 4;
      spin += turn * 90;
      continue;
    }
    const [dc, dr] = STEP[dir];
    const next = { col: col + dc, row: row + dr };
    if (next.col < 0 || next.col >= COLS || next.row < 0 || next.row >= ROWS) continue;
    col = next.col;
    row = next.row;
    trail.push(next);
  }
  return { robot: { col, row, dir, spin }, trail };
}
