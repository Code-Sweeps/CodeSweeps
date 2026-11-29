import { useState } from "react";

// Mini floor + block list for the help slideshow: each block change moves the
// robot right away so kids see what their program would do.

const COLS = 5;
const ROWS = 4;
// Inset from the edge so the robot isn't clipped by overflow:hidden.
const START = { col: 2, row: 3, dir: 0 };
const STEP: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

type Cmd = "forward" | "left" | "right";
type Robot = { col: number; row: number; dir: number; spin: number };

const LABEL: Record<Cmd, string> = {
  forward: "⬆ move forward",
  left: "↶ turn left",
  right: "↷ turn right",
};

/** Pure path for tests and the live preview. */
export function applyProgramForTest(cmds: Cmd[]): { robot: Robot; trail: { col: number; row: number }[] } {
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

export default function TutorialPreview() {
  const [program, setProgram] = useState<Cmd[]>([]);
  const { robot, trail } = applyProgramForTest(program);

  const add = (cmd: Cmd) => setProgram((p) => [...p, cmd].slice(-10));
  const undo = () => setProgram((p) => p.slice(0, -1));
  const clear = () => setProgram([]);

  return (
    <div className="tut-preview">
      <div className="tut-floor" role="img" aria-label="Preview of how the robot would move">
        <div className="tut-grid" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
          {Array.from({ length: COLS * ROWS }, (_, i) => {
            const col = i % COLS;
            const row = Math.floor(i / COLS);
            const visited = trail.some((t) => t.col === col && t.row === row);
            return <span key={i} className={`tut-tile ${visited ? "is-visited" : ""}`} />;
          })}
        </div>
        <span
          className="tut-robot"
          style={
            {
              left: `${((robot.col + 0.5) / COLS) * 100}%`,
              top: `${((robot.row + 0.5) / ROWS) * 100}%`,
              "--spin": `${robot.spin}deg`,
            } as React.CSSProperties
          }
          aria-hidden="true"
        >
          <span className="tut-robot-body">
            <span className="tut-robot-nose" />
          </span>
        </span>
      </div>

      <div className="tut-blocks">
        <p className="tut-blocks-label">Tap a block — the robot preview updates</p>
        <div className="tut-keys" role="group" aria-label="Add a block">
          <button type="button" className="btn btn-small" onClick={() => add("forward")}>
            ⬆ forward
          </button>
          <button type="button" className="btn btn-small" onClick={() => add("left")}>
            ↶ left
          </button>
          <button type="button" className="btn btn-small" onClick={() => add("right")}>
            ↷ right
          </button>
        </div>
        <ol className="tut-program" aria-live="polite">
          <li className="tut-block tut-start">▶ when Run is pressed</li>
          {program.map((c, i) => (
            <li key={i} className={`tut-block tut-${c}`}>
              {LABEL[c]}
            </li>
          ))}
        </ol>
        <div className="tut-edit">
          <button type="button" className="btn btn-quiet btn-small" onClick={undo} disabled={!program.length}>
            Undo last block
          </button>
          <button type="button" className="btn btn-quiet btn-small" onClick={clear} disabled={!program.length}>
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
