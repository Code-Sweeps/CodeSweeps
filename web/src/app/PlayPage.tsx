import { useCallback, useEffect, useRef, useState } from "react";
import * as Blockly from "blockly";
import BlocklyWorkspace from "../blocks/BlocklyWorkspace";
import CodeEditor from "../blocks/CodeEditor";
import { generatePython } from "../blocks/python";
import { compilePython, lineOfBlockId, pythonToBlocks } from "../blocks/pythonToBlocks";
import TrackView from "../levels/TrackView";
import CameraView from "../frames/CameraView";
import { generateProgram } from "../blocks/blocks";
import { starterProgram } from "../blocks/toolbox";
import { emptyProgram, toolboxFor } from "../levels/toolbox";
import { DEFAULT_CONFIG, ProgramRunner, type RunStatus } from "../runtime/runtime";
import { createFakeRobot, type FakeRobot, type Pose } from "../robot/fakeRobot";
import { Odometry, withCommandTracking, type TrackedRobot } from "../levels/odometry";
import { pathMm, rangeOf, toleranceMm } from "../levels/levels";
import { PathTracker, type Pt } from "../levels/pathTracker";
import { recordProgress, type LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import { href } from "./routes";
import { kidsTheme } from "./blocklyTheme";
import Confetti from "./Confetti";

// One level (or free play): blocks on the left, the track, camera and results
// on the right. The robot is swapped for the real one here later; it only needs
// to implement Robot.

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

// Bigger blocks and the kids' theme. Defined once so the workspace isn't rebuilt.
const WORKSPACE_OPTIONS: Blockly.BlocklyOptions = {
  theme: kidsTheme,
  zoom: { controls: true, wheel: true, startScale: 1.1, maxScale: 2, minScale: 0.6 },
  grid: { spacing: 36, length: 3, colour: "#dfe5f2", snap: true },
};

// Blockly measures block text when it draws, so wait for the rounded font first.
const fontsReady: Promise<unknown> =
  typeof document !== "undefined" && document.fonts
    ? Promise.race([
        document.fonts.load('600 15pt "Lexend Variable"'),
        new Promise((r) => setTimeout(r, 1500)),
      ])
    : Promise.resolve();

// One robot for the whole visit, shared by every level, so switching levels
// doesn't start extra timers (and the real robot keeps one connection).
const logListeners = new Set<(msg: string) => void>();
let session: { fake: FakeRobot; robot: TrackedRobot } | null = null;
function getSession() {
  if (!session) {
    const fake = createFakeRobot({ onCommand: (m) => logListeners.forEach((f) => f(m)) });
    session = { fake, robot: withCommandTracking(fake) };
  }
  return session;
}

interface Props {
  /** null = free play */
  level: Level | null;
  nextLevel: Level | null;
  onProgress: (p: LevelProgress) => void;
}

export default function PlayPage({ level, nextLevel, onProgress }: Props) {
  const { fake, robot } = getSession();
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  // Advanced mode: kids type Python instead of using blocks.
  const [mode, setMode] = useState<"blocks" | "code">("blocks");
  const modeRef = useRef(mode); // for the runner's highlight callback
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const [pythonCode, setPythonCode] = useState("");
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const blockCountRef = useRef(0); // blocks in the program that is running
  const allowed = level ? level.blocks : null;
  const [status, setStatus] = useState<RunStatus>("idle");
  const [message, setMessage] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [pose, setPose] = useState<Pose>(ORIGIN);
  const [trail, setTrail] = useState<Pt[]>([]);
  const [offTrack, setOffTrack] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [showHint, setShowHint] = useState(false);
  const [fontLoaded, setFontLoaded] = useState(false);
  const [wins, setWins] = useState(0); // replays the confetti on each win

  useEffect(() => {
    let alive = true;
    fontsReady.then(() => alive && setFontLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const [odometry] = useState(() => new Odometry());
  const [tracker] = useState(() => (level ? new PathTracker(pathMm(level), toleranceMm(level)) : null));
  const runningRef = useRef(false);

  const [runner] = useState(
    () =>
      new ProgramRunner(robot, {
        onHighlight: (id) => {
          if (modeRef.current === "code") setActiveLine(lineOfBlockId(id));
          else workspaceRef.current?.highlightBlock(id);
        },
        onStatus: (s, m) => {
          setStatus(s);
          setMessage(m ?? "");
          runningRef.current = s === "running";
          if (s === "finished") judgeFinish();
        },
      }),
  );

  function judgeFinish() {
    if (!level || !tracker || tracker.state === "off") return;
    if (tracker.reachedGoal(odometry.pose)) {
      const blocks = blockCountRef.current;
      const bonus = level.bonusBlocks !== undefined && blocks <= level.bonusBlocks;
      setResult({ kind: "success", bonus, blocks, bonusBlocks: level.bonusBlocks });
      setWins((w) => w + 1);
      onProgress(recordProgress(level.id, bonus));
    } else {
      setResult({ kind: "missed" });
    }
  }

  // Command log for the grown-ups panel.
  useEffect(() => {
    const add = (m: string) => setLog((l) => [...l.slice(-40), m]);
    logListeners.add(add);
    return () => {
      logListeners.delete(add);
    };
  }, []);

  // Stop the robot when leaving the page.
  useEffect(() => () => runner.stop(), [runner]);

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
      if (tracker && tracker.state === "on" && tracker.update(p).state === "off") {
        setOffTrack(true);
        setResult({ kind: "off" });
        runner.stop();
      }
    });
  }, [robot, odometry, runner, tracker]);

  /** Put the robot back at the start and clear the last attempt. */
  const resetAttempt = useCallback(() => {
    runner.stop();
    fake.reset(); // the real robot gets carried back to the start instead
    odometry.reset();
    tracker?.reset();
    setPose(ORIGIN);
    setTrail([]);
    setOffTrack(false);
    setResult(null);
    setLog([]);
  }, [runner, fake, odometry, tracker]);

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
      resetAttempt();
      ws.updateToolbox(toolboxFor(level ? level.blocks : null));
      ws.clear();
      Blockly.serialization.workspaces.load(level ? emptyProgram : starterProgram, ws);
    },
    [level, resetAttempt],
  );

  const run = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    resetAttempt();
    if (mode === "code") {
      const compiled = compilePython(pythonCode, allowed);
      if (compiled.errors.length > 0) {
        setMessage(compiled.errors[0].message);
        return;
      }
      blockCountRef.current = compiled.blockCount;
      setCode(compiled.program);
      runner.run(compiled.program);
      return;
    }
    const program = generateProgram(ws);
    blockCountRef.current = ws.getAllBlocks(false).length;
    setCode(program);
    runner.run(program);
  };

  /** Blocks -> Python, or Python -> blocks. */
  const toggleMode = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    runner.stop();
    if (mode === "blocks") {
      setPythonCode(generatePython(ws));
      setMode("code");
      return;
    }
    const { json, errors } = pythonToBlocks(pythonCode, allowed);
    if (errors.length > 0) {
      const ok = window.confirm(
        `${errors[0].message}\n\nYour code can't turn into blocks until that's fixed. Go back to the blocks you had before?`,
      );
      if (!ok) return;
    } else {
      ws.clear();
      Blockly.serialization.workspaces.load(json, ws);
    }
    setMode("blocks");
    // Blockly was hidden; let it measure its area again once it's visible.
    requestAnimationFrame(() => Blockly.svgResize(ws));
  };

  const range = rangeOf(level?.range);

  return (
    <div className="play">
      <div className="toolbar">
        <a className="back" href={href({ page: "home" })}>
          ← All levels
        </a>
        <div className="toolbar-title">
          {level ? (
            <>
              <span className="toolbar-level">{level.custom ? "Class level" : `Level ${level.id}`}</span>
              <strong>{level.title}</strong>
              {range && <span className={`chip chip-${range.id}`}>{range.name}</span>}
            </>
          ) : (
            <strong>Free play</strong>
          )}
        </div>
        <button
          className="btn btn-small"
          aria-pressed={mode === "code"}
          onClick={toggleMode}
          disabled={!fontLoaded}
          title={mode === "blocks" ? "Write your program as Python code" : "Turn your code back into blocks"}
        >
          {mode === "blocks" ? "🐍 Advanced mode" : "🧩 Back to blocks"}
        </button>
        <span className={`status status-${status}`}>{STATUS_TEXT[status]}</span>
        <button className="btn btn-run" onClick={run} disabled={status === "running"}>
          ▶ Run
        </button>
        <button className="btn btn-stop" onClick={() => runner.stop()}>
          ■ STOP
        </button>
      </div>

      <main className="main">
        <div className="editor-slot" hidden={mode === "code"}>
          {fontLoaded ? <BlocklyWorkspace onReady={onReady} options={WORKSPACE_OPTIONS} /> : <div className="blockly-area" />}
        </div>
        {mode === "code" && (
          <CodeEditor value={pythonCode} onChange={setPythonCode} allowed={allowed} activeLine={activeLine} />
        )}

        <aside className="panel">
          <div className="panel-goal">
            <p className="instructions">{level ? level.instructions : "Build anything you like, then press Run!"}</p>
            {level?.bonusBlocks !== undefined && (
              <p className="bonus-goal">⭐ Bonus: use {level.bonusBlocks} blocks or fewer</p>
            )}
          </div>

          <div className="panel-views">
            <TrackView
              path={level ? pathMm(level) : null}
              toleranceMm={level ? toleranceMm(level) : 0}
              stepMm={DEFAULT_CONFIG.stepMm}
              pose={pose}
              trail={trail}
              offTrack={offTrack}
            />
            <CameraView />
          </div>

          {result && (
            <div className="result-wrap">
              <ResultBanner result={result} />
              {result.kind === "success" && <Confetti burst={wins} />}
            </div>
          )}
          {result && result.kind !== "success" && (
            <div className="row">
              <button className="btn btn-small" onClick={resetAttempt}>
                ↺ Try again
              </button>
              {level?.hint && !showHint && (
                <button className="btn btn-small" onClick={() => setShowHint(true)}>
                  💡 Show a hint
                </button>
              )}
            </div>
          )}
          {showHint && level?.hint && <p className="hint">Hint: {level.hint}</p>}
          {result?.kind === "success" &&
            (nextLevel ? (
              <a className="btn btn-run btn-next" href={href({ page: "play", levelId: nextLevel.id })}>
                Next level →
              </a>
            ) : (
              <a className="btn btn-run btn-next" href={href({ page: "home" })}>
                Back to all levels
              </a>
            ))}
          {message && <p className="message">{message}</p>}
          {level && <p className="reset-note">Using the real robot? Put it back on the start, facing the same way, before each try.</p>}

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

function ResultBanner({ result }: { result: NonNullable<Result> }) {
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
      </div>
    );
  }
  return (
    <div className="result result-fail">
      <strong>So close! The robot didn't reach the star.</strong>
      <span>Check how many steps each part of the path needs.</span>
    </div>
  );
}
