import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, Play, Star, type LucideIcon } from "lucide-react";
import Confetti from "./Confetti";
import { href } from "./routes";

// The homepage's try-it-now moment: drive a little robot across a tile floor
// with three big keys. Each press adds a block to the program beside it, so
// kids see "code" form before they open a level.

const COLS = 6;
const ROWS = 5;
const START = { col: 0, row: 4, dir: 0 }; // dir 0 = up, 1 = right, 2 = down, 3 = left
const STAR = { col: 4, row: 1 };
const STEP: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

type Cmd = "forward" | "left" | "right";
type Robot = { col: number; row: number; dir: number; spin: number };

const LABEL: Record<Cmd, string> = { forward: "move forward", left: "turn left", right: "turn right" };
const KEY_ICON: Record<Cmd, LucideIcon> = { forward: ArrowUp, left: ArrowLeft, right: ArrowRight };

export default function HeroPlayground() {
  const [robot, setRobot] = useState<Robot>({ ...START, spin: 0 });
  const [program, setProgram] = useState<Cmd[]>([]);
  const [trail, setTrail] = useState<{ col: number; row: number }[]>([{ col: START.col, row: START.row }]);
  const [bump, setBump] = useState(0);
  const [won, setWon] = useState(0); // counts wins, so each one replays the confetti

  const reached = robot.col === STAR.col && robot.row === STAR.row;

  const press = (cmd: Cmd) => {
    if (reached) return;
    if (cmd === "left" || cmd === "right") {
      const turn = cmd === "left" ? -1 : 1;
      setRobot((r) => ({ ...r, dir: (r.dir + turn + 4) % 4, spin: r.spin + turn * 90 }));
      setProgram((p) => [...p, cmd].slice(-12));
      return;
    }
    const [dc, dr] = STEP[robot.dir];
    const next = { col: robot.col + dc, row: robot.row + dr };
    if (next.col < 0 || next.col >= COLS || next.row < 0 || next.row >= ROWS) {
      setBump((b) => b + 1); // the robot wobbles at the edge instead of leaving the floor
      return;
    }
    setRobot((r) => ({ ...r, ...next }));
    setTrail((t) => [...t, next]);
    setProgram((p) => [...p, cmd].slice(-12));
    if (next.col === STAR.col && next.row === STAR.row) setWon((w) => w + 1);
  };

  const reset = () => {
    setRobot({ ...START, spin: 0 });
    setProgram([]);
    setTrail([{ col: START.col, row: START.row }]);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const map: Record<string, Cmd> = { ArrowUp: "forward", ArrowLeft: "left", ArrowRight: "right" };
    const cmd = map[e.key];
    if (cmd) {
      e.preventDefault();
      press(cmd);
    }
  };

  return (
    <div className="playground" onKeyDown={onKey}>
      <div className="playground-floor" role="img" aria-label={reached ? "The robot reached the star" : "A robot on a tile floor, with a star to reach"}>
        <div className="floor-grid" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
          {Array.from({ length: COLS * ROWS }, (_, i) => {
            const col = i % COLS;
            const row = Math.floor(i / COLS);
            const visited = trail.some((t) => t.col === col && t.row === row);
            return <span key={i} className={`tile ${visited ? "tile-visited" : ""}`} />;
          })}
        </div>
        <span className="floor-star" style={pos(STAR.col, STAR.row)} aria-hidden="true">
          <Star className="star-icon" aria-hidden />
        </span>
        <span
          key={bump}
          className={`floor-robot ${bump ? "is-bumping" : ""} ${reached ? "is-happy" : ""}`}
          style={{ ...pos(robot.col, robot.row), "--spin": `${robot.spin}deg` } as React.CSSProperties}
          aria-hidden="true"
        >
          <span className="robot-body">
            <span className="robot-eye" />
            <span className="robot-eye" />
          </span>
        </span>
        <Confetti burst={won} />
      </div>

      <div className="playground-side">
        <p className="playground-title">{reached ? "You coded a path!" : "Drive to the star"}</p>
        {!reached && <p className="playground-tip">Tap the keys, or use your arrow keys.</p>}
        <div className="keys" role="group" aria-label="Robot controls">
          <button className="key key-left" onClick={() => press("left")} aria-label="Turn left" disabled={reached}>
            <ArrowLeft aria-hidden strokeWidth={3} />
          </button>
          <button className="key key-forward" onClick={() => press("forward")} aria-label="Move forward" disabled={reached}>
            <ArrowUp aria-hidden strokeWidth={3} />
          </button>
          <button className="key key-right" onClick={() => press("right")} aria-label="Turn right" disabled={reached}>
            <ArrowRight aria-hidden strokeWidth={3} />
          </button>
        </div>
        <ol
          className="mini-program"
          aria-label="Your program"
          aria-live="polite"
          ref={(el) => {
            if (el) el.scrollTop = el.scrollHeight;
          }}
        >
          <li className="mini-block mini-start">
            <Play className="icon" aria-hidden /> when Run is pressed
          </li>
          {program.map((c, i) => {
            const KeyIcon = KEY_ICON[c];
            return (
              <li key={i} className={`mini-block mini-${c}`}>
                <KeyIcon className="icon" aria-hidden /> {LABEL[c]}
              </li>
            );
          })}
        </ol>
        {reached ? (
          <div className="row">
            <a className="btn btn-run" href={href({ page: "play", levelId: 1 })}>
              Start level 1
            </a>
            <button className="btn btn-quiet" onClick={reset}>
              Again
            </button>
          </div>
        ) : (
          program.length > 0 && (
            <button className="btn btn-small" onClick={reset}>
              Start over
            </button>
          )
        )}
      </div>
    </div>
  );
}

function pos(col: number, row: number): React.CSSProperties {
  return {
    left: `${((col + 0.5) / COLS) * 100}%`,
    top: `${((row + 0.5) / ROWS) * 100}%`,
  };
}
