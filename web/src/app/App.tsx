import { useCallback, useEffect, useRef, useState } from "react";
import * as Blockly from "blockly";
import BlocklyWorkspace from "../blocks/BlocklyWorkspace";
import TrackView from "../levels/TrackView";
import CameraView from "../frames/CameraView";
import { generateProgram } from "../blocks/blocks";
import { starterProgram } from "../blocks/toolbox";
import { emptyProgram, toolboxFor } from "../levels/toolbox";
import { DEFAULT_CONFIG, ProgramRunner, type RunStatus } from "../runtime/runtime";
import { createFakeRobot, type Pose } from "../robot/fakeRobot";
import { Odometry, withCommandTracking } from "../levels/odometry";
import { LEVELS, pathMm, toleranceMm } from "../levels/levels";
import { PathTracker, type Pt } from "../levels/pathTracker";
import type { Level } from "../levels/types";
import "./App.css";

// Temporary page for the blocks, runtime and levels. The app shell, simulator
// and real robot connection replace parts of this later; the real robot only
// needs to be passed in place of createFakeRobot().

const STATUS_TEXT: Record<RunStatus, string> = {
  idle: "Ready",
  running: "Running…",
  finished: "Done!",
  stopped: "Stopped",
  error: "Oops",
};

type Result =
  | { kind: "success"; bonus: boolean; blocks: number; bonusBlocks?: number }
  | { kind: "off" }
  | { kind: "missed" }
  | null;

const ORIGIN: Pose = { x: 0, y: 0, heading: 0 };

export default function App() {
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [message, setMessage] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [pose, setPose] = useState<Pose>(ORIGIN);
  const [trail, setTrail] = useState<Pt[]>([]);
  const [offTrack, setOffTrack] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [levelIndex, setLevelIndex] = useState<number | null>(0); // null = free play
  const [completed, setCompleted] = useState<Record<number, "done" | "bonus">>({});

  const level: Level | null = levelIndex === null ? null : LEVELS[levelIndex];

  // Things the telemetry and status callbacks read, kept in refs so those
  // callbacks can be created once.
  const levelRef = useRef<Level | null>(level);
  const trackerRef = useRef<PathTracker | null>(null);
  const runningRef = useRef(false);

  // Created once per page. Swap createFakeRobot for the simulator or the real
  // WebSocket robot when those exist; nothing else needs to change.
  const [fake] = useState(() =>
    createFakeRobot({ onCommand: (m) => setLog((l) => [...l.slice(-40), m]) }),
  );
  const [robot] = useState(() => withCommandTracking(fake));
  const [odometry] = useState(() => new Odometry());

  const [runner] = useState(
    () =>
      new ProgramRunner(robot, {
        onHighlight: (id) => workspaceRef.current?.highlightBlock(id),
        onStatus: (s, m) => {
          setStatus(s);
          setMessage(m ?? "");
          runningRef.current = s === "running";
          if (s === "finished") judgeFinish();
        },
      }),
  );

  function judgeFinish() {
    const lvl = levelRef.current;
    const tracker = trackerRef.current;
    if (!lvl || !tracker || tracker.state === "off") return;
    if (tracker.reachedGoal(odometry.pose)) {
      const blocks = workspaceRef.current?.getAllBlocks(false).length ?? 0;
      const bonus = lvl.bonusBlocks !== undefined && blocks <= lvl.bonusBlocks;
      setResult({ kind: "success", bonus, blocks, bonusBlocks: lvl.bonusBlocks });
      setCompleted((c) => ({ ...c, [lvl.id]: bonus || c[lvl.id] === "bonus" ? "bonus" : "done" }));
    } else {
      setResult({ kind: "missed" });
    }
  }

  // Follow the robot: update the pose, the trail, and check the path.
  useEffect(() => {
    return robot.onTelemetry((t) => {
      const p = odometry.update(t, robot.lastLeft, robot.lastRight);
      setPose({ ...p });
      if (!runningRef.current) return;
      setTrail((tr) => {
        const last = tr[tr.length - 1];
        return !last || Math.hypot(last.x - p.x, last.y - p.y) > 10 ? [...tr, { x: p.x, y: p.y }] : tr;
      });
      const tracker = trackerRef.current;
      if (tracker && tracker.state === "on" && tracker.update(p).state === "off") {
        setOffTrack(true);
        setResult({ kind: "off" });
        runner.stop();
      }
    });
  }, [robot, odometry, runner]);

  /** Put the robot back at the start and clear the last attempt. */
  const resetAttempt = useCallback(() => {
    runner.stop();
    fake.reset(); // the real robot gets carried back to the start instead
    odometry.reset();
    trackerRef.current?.reset();
    setPose(ORIGIN);
    setTrail([]);
    setOffTrack(false);
    setResult(null);
    setLog([]);
  }, [runner, fake, odometry]);

  const openLevel = useCallback(
    (index: number | null) => {
      const lvl = index === null ? null : LEVELS[index];
      setLevelIndex(index);
      levelRef.current = lvl;
      trackerRef.current = lvl ? new PathTracker(pathMm(lvl), toleranceMm(lvl)) : null;
      resetAttempt();
      setCode("");
      const ws = workspaceRef.current;
      if (ws) {
        ws.updateToolbox(toolboxFor(lvl ? lvl.blocks : null));
        ws.clear();
        Blockly.serialization.workspaces.load(lvl ? emptyProgram : starterProgram, ws);
      }
    },
    [resetAttempt],
  );

  const onReady = useCallback(
    (ws: Blockly.WorkspaceSvg) => {
      workspaceRef.current = ws;
      // Dev only: lets you poke at the workspace from the browser console.
      if (import.meta.env.DEV) {
        Object.assign(window, {
          workspace: ws,
          loadProgram: (json: object) => Blockly.serialization.workspaces.load(json, ws),
        });
      }
      openLevel(levelRef.current ? LEVELS.indexOf(levelRef.current) : null);
    },
    [openLevel],
  );

  const run = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    resetAttempt();
    const program = generateProgram(ws);
    setCode(program);
    runner.run(program);
  };

  const path = level ? pathMm(level) : null;

  return (
    <div className="app">
      <header className="topbar">
        <h1>Roomba Coder</h1>
        <span className={`status status-${status}`}>{STATUS_TEXT[status]}</span>
        <div className="spacer" />
        <button className="btn btn-run" onClick={run} disabled={status === "running"}>
          ▶ Run
        </button>
        <button className="btn btn-stop" onClick={() => runner.stop()}>
          ■ STOP
        </button>
      </header>

      <nav className="levelbar" aria-label="Levels">
        {LEVELS.map((l, i) => (
          <button
            key={l.id}
            className={`level-btn ${levelIndex === i ? "active" : ""}`}
            onClick={() => openLevel(i)}
          >
            {l.id}
            {completed[l.id] === "bonus" ? " ⭐" : completed[l.id] ? " ✓" : ""}
          </button>
        ))}
        <button className={`level-btn ${levelIndex === null ? "active" : ""}`} onClick={() => openLevel(null)}>
          Free play
        </button>
      </nav>

      <main className="main">
        <BlocklyWorkspace onReady={onReady} />

        <aside className="panel">
          {level ? (
            <>
              <h2 className="level-title">
                Level {level.id}: {level.title}
              </h2>
              <p className="instructions">{level.instructions}</p>
            </>
          ) : (
            <>
              <h2 className="level-title">Free play</h2>
              <p className="instructions">Build anything you like!</p>
            </>
          )}

          <div className="panel-views">
            <TrackView
              path={path}
              toleranceMm={level ? toleranceMm(level) : 0}
              stepMm={DEFAULT_CONFIG.stepMm}
              pose={pose}
              trail={trail}
              offTrack={offTrack}
            />
            <CameraView />
          </div>

          {result && <ResultBanner result={result} level={level} />}
          {result && result.kind !== "success" && (
            <button className="btn btn-small" onClick={resetAttempt}>
              ↺ Try again
            </button>
          )}
          {result?.kind === "success" && levelIndex !== null && levelIndex < LEVELS.length - 1 && (
            <button className="btn btn-run btn-next" onClick={() => openLevel(levelIndex + 1)}>
              Next level →
            </button>
          )}
          {message && <p className="message">{message}</p>}

          <details className="debug">
            <summary>For grown-ups: commands and code</summary>
            <p className="pose">
              x {(pose.x / 10).toFixed(0)} cm · y {(pose.y / 10).toFixed(0)} cm · facing{" "}
              {(((pose.heading % 360) + 360) % 360).toFixed(0)}°
            </p>
            <button className="btn btn-small" onClick={() => fake.bump("both")}>
              Pretend bump
            </button>
            <ol className="log">
              {log.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ol>
            <pre className="code">{code || "(press Run)"}</pre>
          </details>
        </aside>
      </main>
    </div>
  );
}

function ResultBanner({ result, level }: { result: NonNullable<Result>; level: Level | null }) {
  if (result.kind === "success") {
    return (
      <div className="result result-success">
        <strong>You did it! 🎉</strong>
        {result.bonus ? (
          <span>⭐ Bonus star: only {result.blocks} blocks!</span>
        ) : result.bonusBlocks !== undefined ? (
          <span>
            Can you do it with {result.bonusBlocks} blocks or fewer? You used {result.blocks}.
          </span>
        ) : null}
      </div>
    );
  }
  if (result.kind === "off") {
    return (
      <div className="result result-fail">
        <strong>Oops! The robot left the path.</strong>
        <span>Look at where the robot's line turned red, then fix your code.</span>
        {level?.hint && <span className="hint">Hint: {level.hint}</span>}
      </div>
    );
  }
  return (
    <div className="result result-fail">
      <strong>So close! The robot didn't reach the star.</strong>
      <span>Check how many steps each part of the path needs.</span>
      {level?.hint && <span className="hint">Hint: {level.hint}</span>}
    </div>
  );
}
