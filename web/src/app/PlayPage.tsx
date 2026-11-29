import { useCallback, useEffect, useRef, useState } from "react";
import * as Blockly from "blockly";
import BlocklyWorkspace from "../blocks/BlocklyWorkspace";
import TrackView from "../levels/TrackView";
import CameraView from "../frames/CameraView";
import { generateProgram } from "../blocks/blocks";
import { TEACH_BUTTON, starterProgram } from "../blocks/toolbox";
import { emptyProgram, toolboxFor } from "../levels/toolbox";
import { DEFAULT_CONFIG, ProgramRunner, type RunStatus } from "../runtime/runtime";
import { createFakeRobot, type FakeRobot, type Pose } from "../robot/fakeRobot";
import { Odometry, withCommandTracking, type TrackedRobot } from "../levels/odometry";
import { pathMm, rangeOf, toleranceMm } from "../levels/levels";
import { PathTracker, type Pt } from "../levels/pathTracker";
import { recordProgress, type LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import { onPrediction, runOverlay, useLabels, useVisionStatus, useVisionView } from "../vision";
import { linkBlocks } from "../teach/linkBlocks";
import { recallFreePlay, rememberFreePlay } from "./freePlay";
import { go, href } from "./routes";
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
  /** Stops the block menu following the taught objects, for the workspace that is going away. */
  const unlinkRef = useRef<(() => void) | null>(null);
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
  // The robot looks for taught variables while this page is open and at least
  // one has been taught. Boxes go on the camera; the readout says what it sees.
  const labels = useLabels();
  const seeing = useVisionView("run", labels.length > 0);
  const vision = useVisionStatus();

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
      new ProgramRunner(
        robot,
        {
          onHighlight: (id) => workspaceRef.current?.highlightBlock(id),
          onStatus: (s, m) => {
            setStatus(s);
            setMessage(m ?? "");
            runningRef.current = s === "running";
            if (s === "finished") judgeFinish();
          },
        },
        {},
        // What the robot sees, for the "when I see" and "if I see" blocks.
        { onPrediction },
      ),
  );

  function judgeFinish() {
    if (!level || !tracker || tracker.state === "off") return;
    if (tracker.reachedGoal(odometry.pose)) {
      const blocks = workspaceRef.current?.getAllBlocks(false).length ?? 0;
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
  useEffect(() => () => unlinkRef.current?.(), []);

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
      ws.clear();
      // Free play picks up where the kid left off, such as after teaching the robot an object.
      Blockly.serialization.workspaces.load(level ? emptyProgram : (recallFreePlay() ?? starterProgram), ws);
      // The Seeing menu's button goes to the Teach page.
      ws.registerButtonCallback(TEACH_BUTTON, () => go({ page: "teach" }));
      // The block menu, with a ready-made "when I see" for each taught object,
      // kept up to date as objects are taught or forgotten.
      unlinkRef.current?.();
      unlinkRef.current = linkBlocks(ws, { toolbox: (taught) => toolboxFor(level ? level.blocks : null, taught) });
    },
    [level, resetAttempt],
  );

  /** Leaving free play: keep the blocks for when the kid comes back. */
  const onDispose = useCallback(
    (ws: Blockly.WorkspaceSvg) => {
      if (!level) rememberFreePlay(Blockly.serialization.workspaces.save(ws));
    },
    [level],
  );

  const run = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    resetAttempt();
    const program = generateProgram(ws);
    setCode(program);
    runner.run(program);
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
        {/* Teaching makes a variable. The kid comes back here to code with it. */}
        {!level && (
          <a className="btn btn-teach" href={href({ page: "teach" })}>
            📷 Teach the robot
          </a>
        )}
        <span className={`status status-${status}`}>{STATUS_TEXT[status]}</span>
        <button className="btn btn-run" onClick={run} disabled={status === "running"}>
          ▶ Run
        </button>
        <button className="btn btn-stop" onClick={() => runner.stop()}>
          ■ STOP
        </button>
      </div>

      <main className="main">
        {fontLoaded ? (
          <BlocklyWorkspace onReady={onReady} onDispose={onDispose} options={WORKSPACE_OPTIONS} />
        ) : (
          <div className="blockly-area" />
        )}

        <aside className="panel">
          <div className="panel-goal">
            <p className="instructions">
              {level
                ? level.instructions
                : labels.length > 0
                  ? "Build anything you like!"
                  : "Build anything you like! To use the Seeing blocks, teach the robot an object first."}
            </p>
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
            <CameraView overlay={runOverlay(seeing)} />
          </div>

          <p className="vision-readout" aria-live="polite">
            {vision.status === "error" ? (
              `Vision: ${vision.error}`
            ) : labels.length === 0 ? (
              <>
                The robot hasn&apos;t learned any objects yet. <a href={href({ page: "teach" })}>Teach it one</a>.
              </>
            ) : !seeing ? (
              "Getting the robot's eyes ready…"
            ) : seeing.prediction.variable ? (
              <>
                Robot sees: <code>{seeing.prediction.variable}</code> ({Math.round(seeing.prediction.confidence * 100)}
                %)
              </>
            ) : (
              "Robot sees: nothing"
            )}
          </p>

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
      <strong>So close! The robot didn't reach the ⭐.</strong>
      <span>Check how many steps each part of the path needs.</span>
    </div>
  );
}
