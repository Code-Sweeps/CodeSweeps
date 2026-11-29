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
import { DEFAULT_CONFIG, ProgramRunner, type RunStatus, type RuntimeEvents } from "../runtime/runtime";
import { createFakeRobot, type FakeRobot, type Pose } from "../robot/fakeRobot";
import { createEsp32Robot, type ConnectionStatus, type Esp32Robot } from "../robot/esp32Robot";
import { DEFAULT_WORLD } from "../robot/simWorld";
import { Odometry, withCommandTracking, type TrackedRobot } from "../levels/odometry";
import { GOAL_RADIUS_MM, pathMm, rangeOf, toleranceMm } from "../levels/levels";
import { PathTracker, type Pt } from "../levels/pathTracker";
import { CheckpointTracker, moveResult } from "../levels/checkpoints";
import { endRunOnStatus, RunRecorder } from "../levels/runRecorder";
import { recordProgress, type LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import RunControls, { type Target } from "../run/RunControls";
import RobotSees from "../run/RobotSees";
import SimulatorView from "../sim/SimulatorView";
import { href } from "./routes";
import ViewSwitch, { type View } from "./ViewSwitch";
import TeachSlot from "./TeachSlot";
import { kidsTheme } from "./blocklyTheme";
import Confetti from "./Confetti";

// One level (or free play): blocks on the left, the track, camera and results
// on the right. Programs run on the simulator by default; the real robot is a
// deliberate switch in the toolbar (RunControls).
//
// Where the robot's position comes from:
// - Levels (both robots) and free play on the real robot: odometry from the
//   wheel encoders, drawn by TrackView. Same code for both robots.
// - Free play in the simulator: the simulator's own pose, drawn by
//   SimulatorView in an arena with walls and a box to bump into.

type Result =
  | { kind: "success"; bonus: boolean; blocks: number; bonusBlocks?: number }
  | { kind: "off" }
  | { kind: "missed"; past: boolean }
  | null;

const ORIGIN: Pose = { x: 0, y: 0, heading: 0 };
const ASLEEP_MSG = "The robot is asleep. Ask your teacher to check it!";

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

// The fake robot drives at real speed, so it can rewind as fast as the runtime
// allows. The real robot keeps the runtime's lower reverse-speed cap.
const RUNTIME_OPTIONS: Record<Target, { rewindMaxSpeed?: number }> = { sim: { rewindMaxSpeed: 500 }, real: {} };

/** ESP32 in access-point mode is 192.168.4.1; on our router it gets another address. */
const DEFAULT_ESP32_URL = "ws://192.168.4.1:81";
const URL_KEY = "roomba.esp32Url";

/** Accept "192.168.4.1", "192.168.4.1:81" or a full ws:// URL. */
function normaliseUrl(input: string): string {
  let u = input.trim();
  if (!/^wss?:\/\//.test(u)) u = `ws://${u}`;
  if (!/:\d+(\/|$)/.test(u.replace(/^wss?:\/\//, ""))) u = u.replace(/\/?$/, ":81");
  return u;
}

/**
 * The ESP32 address: `?robot=<ip>` in the page URL wins, then the last one
 * used. It only fills the address box; the app never switches to the real
 * robot by itself.
 */
function loadUrl(): string {
  const fromPage = new URLSearchParams(window.location.search).get("robot");
  if (fromPage) return normaliseUrl(fromPage);
  try {
    return localStorage.getItem(URL_KEY) || DEFAULT_ESP32_URL;
  } catch {
    return DEFAULT_ESP32_URL;
  }
}
function saveUrl(url: string) {
  try {
    localStorage.setItem(URL_KEY, url); // only the address; never programs or camera data
  } catch {
    /* private window etc.: just don't remember it */
  }
}

// Both robots live for the whole visit, shared by every level, so switching
// levels doesn't start extra timers and the real robot keeps one connection.
// Each is wrapped to remember the last wheel speeds, which odometry needs.
const logListeners = new Set<(msg: string) => void>();
interface Session {
  fake: FakeRobot;
  real: Esp32Robot;
  tracked: Record<Target, TrackedRobot>;
  /** Which robot programs run on; kept across levels. */
  target: Target;
  /** Sends run records to the Go recorder (#59) while a play page is open. */
  recorder: RunRecorder;
}
let session: Session | null = null;
function getSession(): Session {
  if (!session) {
    const onCommand = (m: string) => logListeners.forEach((f) => f(m));
    const fake = createFakeRobot({ onCommand });
    const real = createEsp32Robot(null, { onCommand });
    session = { fake, real, tracked: { sim: withCommandTracking(fake), real: withCommandTracking(real) }, target: "sim", recorder: new RunRecorder() };
  }
  return session;
}
/** Remember which robot programs run on, for the next level. */
function rememberTarget(t: Target) {
  getSession().target = t;
}

interface Props {
  /** null = free play */
  level: Level | null;
  nextLevel: Level | null;
  onProgress: (p: LevelProgress) => void;
}

export default function PlayPage({ level, nextLevel, onProgress }: Props) {
  const s = getSession();
  const { fake, real } = s;
  const [target, setTarget] = useState<Target>(s.target);
  const robot = s.tracked[target];
  const [link, setLink] = useState<ConnectionStatus>(() => real.getStatus());
  const [url, setUrl] = useState<string>(() => real.getUrl() ?? loadUrl());
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  // Advanced mode: kids type Python instead of using blocks.
  const [mode, setMode] = useState<"blocks" | "code">("blocks");
  const modeRef = useRef(mode); // for the runner's highlight callback
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const [pythonCode, setPythonCode] = useState("");
  // Code (build the program) or Teach (show the robot objects). Teach is for
  // free play only: levels don't use vision.
  const [view, setView] = useState<View>("code");
  const showTeach = !level && view === "teach";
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
  const [needsPlacing, setNeedsPlacing] = useState(false); // a rewind couldn't finish
  const [backingUp, setBackingUp] = useState(false); // both wheels in reverse

  useEffect(() => {
    let alive = true;
    fontsReady.then(() => alive && setFontLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const [odometry] = useState(() => new Odometry());
  const [tracker] = useState(() => (level ? new PathTracker(pathMm(level), toleranceMm(level), GOAL_RADIUS_MM) : null));
  const runningRef = useRef(false);
  const rewindingRef = useRef(false);

  // One runner per robot; the active one follows the toolbar switch.
  // Run records (#59): checkpoints are the corners of the level's path.
  const [checkpoints] = useState(() => new CheckpointTracker<Pose>(level ? pathMm(level) : [], level ? toleranceMm(level) : 0));
  const lastBlockRef = useRef<string | null>(null);
  const offTrackRef = useRef(false);

  const [runners] = useState(() => {
    const { recorder } = s;
    const events: RuntimeEvents = {
      onHighlight: (id) => {
        if (modeRef.current === "code") setActiveLine(lineOfBlockId(id));
        else workspaceRef.current?.highlightBlock(id);
        if (id && id !== lastBlockRef.current) {
          const { kind, args } = blockInfo(workspaceRef.current, id);
          recorder.block(lastBlockRef.current, id, kind, args);
          lastBlockRef.current = id;
        }
      },
      onMove: (mv) => recorder.moveEnd(mv, moveResult(mv.wantMm, mv.gotMm, moveToleranceMm(mv.wantMm))),
      onStatus: (st, m) => {
        if (st === "error" && rewindingRef.current) setNeedsPlacing(true);
        setStatus(st);
        setMessage(m ?? "");
        runningRef.current = st === "running";
        rewindingRef.current = st === "rewinding";
        if (st === "finished") judgeFinish();
        endRunOnStatus(recorder, checkpoints, st, offTrackRef.current);
      },
    };
    return {
      sim: new ProgramRunner(s.tracked.sim, events, RUNTIME_OPTIONS.sim),
      real: new ProgramRunner(s.tracked.real, events, RUNTIME_OPTIONS.real),
    };
  });
  const runner = runners[target];

  function judgeFinish() {
    if (!level || !tracker || tracker.state === "off") return;
    if (tracker.reachedGoal(odometry.pose)) {
      const blocks = blockCountRef.current;
      const bonus = level.bonusBlocks !== undefined && blocks <= level.bonusBlocks;
      setResult({ kind: "success", bonus, blocks, bonusBlocks: level.bonusBlocks });
      setWins((w) => w + 1);
      onProgress(recordProgress(level.id, bonus));
    } else {
      setResult({ kind: "missed", past: tracker.miss(odometry.pose) === "past" });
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

  const stopAll = useCallback(() => {
    runners.sim.stop();
    runners.real.stop();
  }, [runners]);

  // Stop the robots when leaving the page. (The real robot also sends its
  // own stop when the browser tab closes.)
  useEffect(() => stopAll, [stopAll]);

  // The real robot's connection light.
  useEffect(() => real.onStatus(setLink), [real]);

  // Talk to the run recorder only while a play page is open.
  useEffect(() => {
    s.recorder.connect();
    return () => s.recorder.close();
  }, [s]);

  // Levels are open floor; free play in the simulator gets the arena with walls and a box.
  useEffect(() => {
    fake.setWorld(level ? null : DEFAULT_WORLD);
  }, [fake, level]);

  // Follow the robot: update the pose, the trail, and check the path.
  useEffect(() => {
    return robot.onTelemetry((t) => {
      const p = odometry.update(t, robot.lastLeft, robot.lastRight);
      setPose({ ...p });
      setBackingUp(robot.lastLeft < 0 && robot.lastRight < 0);
      if (rewindingRef.current) {
        // Rub out the line behind the robot as it backs along it.
        setTrail((tr) => {
          let n = tr.length;
          while (n > 0 && Math.hypot(tr[n - 1].x - p.x, tr[n - 1].y - p.y) < 25) n--;
          return n === tr.length ? tr : tr.slice(0, n);
        });
        return;
      }
      if (!runningRef.current) return;
      const hit = checkpoints.update(p);
      if (hit) s.recorder.checkpoint(hit.index, hit.pose, hit.distanceMm);
      setTrail((tr) => {
        const last = tr[tr.length - 1];
        return !last || Math.hypot(last.x - p.x, last.y - p.y) > 10 ? [...tr, { x: p.x, y: p.y }] : tr;
      });
      if (tracker && tracker.state === "on" && tracker.update(p).state === "off") {
        offTrackRef.current = true;
        setOffTrack(true);
        setResult({ kind: "off" });
        runner.stop();
      }
    });
  }, [s, robot, odometry, runner, tracker, checkpoints]);

  /** Clear the last attempt. The robot is at the start. */
  const clearAttempt = useCallback(() => {
    odometry.reset();
    tracker?.reset();
    checkpoints.reset();
    offTrackRef.current = false;
    lastBlockRef.current = null;
    setPose(ORIGIN);
    setTrail([]);
    setOffTrack(false);
    setResult(null);
    setNeedsPlacing(false);
  }, [odometry, tracker, checkpoints]);

  /** The robot was put on the start by hand (or a new level opened). */
  const placedOnStart = useCallback(() => {
    stopAll();
    runners.sim.clearHistory();
    runners.real.clearHistory();
    fake.reset(); // the pretend robot "gets carried"; the real one is moved by hand
    clearAttempt();
    setLog([]);
  }, [stopAll, runners, fake, clearAttempt]);

  /** Drive back along the path to the start, then maybe do something. */
  const goBack = useCallback(
    (then?: () => void) => {
      setResult(null);
      setOffTrack(false);
      setNeedsPlacing(false);
      runner.rewind(() => {
        if (runner === runners.sim) fake.reset(); // the pretend robot ends within a few mm; snap away the rounding
        clearAttempt();
        then?.();
      });
    },
    [runner, runners, fake, clearAttempt],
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
      placedOnStart();
      ws.updateToolbox(toolboxFor(level ? level.blocks : null));
      ws.clear();
      Blockly.serialization.workspaces.load(level ? emptyProgram : starterProgram, ws);
    },
    [level, placedOnStart],
  );

  const run = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    if (target === "real" && link !== "connected") {
      setStatus("error");
      setMessage(ASLEEP_MSG);
      return;
    }
    let program: string;
    if (mode === "code") {
      const compiled = compilePython(pythonCode, allowed);
      if (compiled.errors.length > 0) {
        setMessage(compiled.errors[0].message);
        return;
      }
      blockCountRef.current = compiled.blockCount;
      program = compiled.program;
    } else {
      program = generateProgram(ws);
      blockCountRef.current = ws.getAllBlocks(false).length;
    }
    setCode(program);
    const start = () => {
      s.recorder.start(level ? level.id : null, target, level ? pathMm(level) : []);
      runner.run(program);
    };
    // Every try starts from the start: if the robot isn't there, drive back first.
    if (runner.canRewind) {
      goBack(start);
    } else {
      clearAttempt();
      setLog([]);
      start();
    }
  };

  /**
   * Code <-> Teach. The block editor stays mounted (only hidden), so the kid's
   * program is kept; Blockly measures its area again when it comes back.
   */
  const changeView = (v: View) => {
    setView(v);
    const ws = workspaceRef.current;
    if (v === "code" && mode === "blocks" && ws) requestAnimationFrame(() => Blockly.svgResize(ws));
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

  const switchTarget = (t: Target) => {
    if (t === target) return;
    rememberTarget(t);
    setTarget(t);
    setStatus("idle");
    setMessage("");
    placedOnStart(); // stops both robots; the other robot's path doesn't apply
  };

  const connect = () => {
    const u = normaliseUrl(url);
    setUrl(u);
    saveUrl(u);
    real.connect(u);
  };

  const linkOk = link === "connected";
  // Once the robot wakes up, the "robot is asleep" warning from an earlier Run no longer applies.
  const stale = linkOk && message === ASLEEP_MSG;
  const shownStatus: RunStatus = stale ? "idle" : status;
  const shownMessage = stale ? "" : message;
  const showArena = target === "sim" && !level;

  const busy = status === "running" || status === "rewinding";
  const canGoBack = !busy && !needsPlacing && runner.canRewind;

  const range = rangeOf(level?.range);

  return (
    <div className="play">
      <div className="toolbar">
        <div className="toolbar-start">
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
        </div>
        <div className="toolbar-modes">
          {!level && <ViewSwitch view={view} onChange={changeView} />}
          {!showTeach && (
            <button
              className="btn btn-small"
              aria-pressed={mode === "code"}
              onClick={toggleMode}
              disabled={!fontLoaded}
              title={mode === "blocks" ? "Write your program as Python code" : "Turn your code back into blocks"}
            >
              {mode === "blocks" ? "🐍 Advanced mode" : "🧩 Back to blocks"}
            </button>
          )}
        </div>
        <div className="toolbar-run">
          <button className="btn btn-back" onClick={() => goBack()} disabled={!canGoBack}>
            ↺ Back to start
          </button>
          <RunControls
            target={target}
            status={shownStatus}
            link={link}
            blocked={needsPlacing}
            onRun={run}
            onStop={stopAll}
            onTargetChange={switchTarget}
          />
        </div>
      </div>

      {showTeach && <TeachSlot />}
      <main className="main" hidden={showTeach}>
        <div className="editor-slot" hidden={mode === "code"}>
          {fontLoaded ? <BlocklyWorkspace onReady={onReady} options={WORKSPACE_OPTIONS} /> : <div className="blockly-area" />}
        </div>
        {mode === "code" && (
          <CodeEditor value={pythonCode} onChange={setPythonCode} allowed={allowed} activeLine={activeLine} />
        )}

        <aside className="panel">
          {target === "real" && (
            <form
              className="connect"
              onSubmit={(e) => {
                e.preventDefault();
                connect();
              }}
            >
              <label htmlFor="esp32-url">Robot address</label>
              <input
                id="esp32-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="192.168.4.1"
                spellCheck={false}
                autoComplete="off"
              />
              <div className="row">
                <button className="btn btn-small" type="submit">
                  {link === "off" ? "Connect" : "Reconnect"}
                </button>
                {link !== "off" && (
                  <button className="btn btn-small" type="button" onClick={() => real.disconnect()}>
                    Disconnect
                  </button>
                )}
                <button className="btn btn-small" type="button" disabled={!linkOk} onClick={() => real.sound(0)}>
                  ♪ Beep
                </button>
              </div>
              <p className="connect-hint">
                Testing without the robot? In <code>shared/</code>, run <code>npm run fake-esp32</code>, then connect to{" "}
                <code>localhost</code>.
              </p>
            </form>
          )}

          <div className="panel-goal">
            <p className="instructions">{level ? level.instructions : "Build anything you like, then press Run!"}</p>
            {level?.bonusBlocks !== undefined && (
              <p className="bonus-goal">⭐ Bonus: use {level.bonusBlocks} blocks or fewer</p>
            )}
          </div>

          <div className="panel-views">
            {showArena ? (
              <SimulatorView robot={fake} stepMm={DEFAULT_CONFIG.stepMm} />
            ) : (
              <TrackView
                path={level ? pathMm(level) : null}
                toleranceMm={level ? toleranceMm(level) : 0}
                stepMm={DEFAULT_CONFIG.stepMm}
                pose={pose}
                trail={trail}
                offTrack={offTrack}
                rewinding={status === "rewinding" && backingUp}
                goalRadiusMm={GOAL_RADIUS_MM}
              />
            )}
            <CameraView />
          </div>
          {/* Vision is for free play only. The vision module (WS2-3) plugs in here as the source. */}
          {!level && <RobotSees source={null} />}

          {result && (
            <div className="result-wrap">
              <ResultBanner result={result} />
              {result.kind === "success" && <Confetti burst={wins} />}
            </div>
          )}
          {needsPlacing && (
            <div className="result result-fail">
              <strong>The robot stopped on the way back.</strong>
              <span>Carry it to the start, facing the same way, then press the button.</span>
              <button className="btn btn-small" onClick={placedOnStart}>
                It's on the start
              </button>
            </div>
          )}
          {result && result.kind !== "success" && (
            <div className="row">
              <button className="btn btn-small" onClick={() => goBack()} disabled={busy}>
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
          {result?.kind === "success" && (
            <div className="row">
              <button className="btn btn-small" onClick={() => goBack()} disabled={busy}>
                ↺ Do it again
              </button>
            </div>
          )}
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
          {shownMessage && <p className="message">{shownMessage}</p>}
          <p className="reset-note">
            The robot drives itself back to the start along its path. Keep the space behind it clear: it can't see
            backwards.
          </p>

          <details className="debug">
            <summary>For grown-ups: commands and code</summary>
            <p className="pose">
              x {(pose.x / 10).toFixed(0)} cm · y {(pose.y / 10).toFixed(0)} cm · facing{" "}
              {(((pose.heading % 360) + 360) % 360).toFixed(0)}° (from the wheel encoders)
            </p>
            {target === "sim" && (
              <button className="btn btn-small" onClick={() => fake.bump("both")}>
                Pretend bump
              </button>
            )}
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

/**
 * How far a move may end from its target and still count as on target [suggested]:
 * 2 cm, or 10% of the move for long moves and turns.
 */
function moveToleranceMm(wantMm: number): number {
  return Math.max(20, wantMm * 0.1);
}

/** A block's type and its inputs' values, e.g. move_forward {STEPS: 3}, for run records. */
function blockInfo(ws: Blockly.WorkspaceSvg | null, id: string): { kind: string; args: Record<string, string | number> } {
  const block = ws?.getBlockById(id);
  if (!block) return { kind: "unknown", args: {} };
  const args: Record<string, string | number> = {};
  for (const input of block.inputList) {
    for (const field of input.fieldRow) {
      if (field.name) args[field.name] = toArg(field.getValue());
    }
    // Number inputs hold a shadow block (e.g. math_number) with the value.
    const child = input.connection?.targetBlock();
    if (child?.isShadow()) {
      const f = child.inputList.flatMap((i) => i.fieldRow).find((x) => x.name);
      if (f) args[input.name] = toArg(f.getValue());
    }
  }
  return { kind: block.type, args };
}
function toArg(v: unknown): string | number {
  return typeof v === "number" ? v : String(v);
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
  if (result.past) {
    return (
      <div className="result result-fail">
        <strong>Whoa! The robot drove past the star.</strong>
        <span>The middle of the robot has to stop on the star. Try fewer steps.</span>
      </div>
    );
  }
  return (
    <div className="result result-fail">
      <strong>So close! The robot stopped before the star.</strong>
      <span>The middle of the robot has to stop on the star. Count the dots again.</span>
    </div>
  );
}
