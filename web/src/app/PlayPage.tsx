import { useCallback, useEffect, useRef, useState } from "react";
import * as Blockly from "blockly";
import BlocklyWorkspace from "../blocks/BlocklyWorkspace";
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
import { pathMm, rangeOf, toleranceMm } from "../levels/levels";
import { PathTracker, type Pt } from "../levels/pathTracker";
import { CheckpointTracker, moveResult } from "../levels/checkpoints";
import { RunRecorder, type RunEndStatus } from "../levels/runRecorder";
import { recordProgress, type LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import RunControls, { type Target } from "../run/RunControls";
import RobotSees from "../run/RobotSees";
import SimulatorView from "../sim/SimulatorView";
import { href } from "./routes";
import { kidsTheme } from "./blocklyTheme";
import Confetti from "./Confetti";

// One level (or free play): blocks on the left, the track, camera and results
// on the right. Programs run on the simulator by default; the real robot is a
// deliberate switch in the toolbar.
//
// Where the robot's position comes from:
// - Levels (both robots) and free play on the real robot: odometry from the
//   wheel encoders, drawn by TrackView. Same code for both robots.
// - Free play in the simulator: the simulator's own pose, drawn by
//   SimulatorView in an arena with walls and a box to bump into.

type Result =
  | { kind: "success"; bonus: boolean; blocks: number; bonusBlocks?: number }
  | { kind: "off" }
  | { kind: "missed" }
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
  /** Sends run records to the Go recorder (#59), if it is running. */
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
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const [target, setTarget] = useState<Target>(s.target);
  const [link, setLink] = useState<ConnectionStatus>(() => real.getStatus());
  const [url, setUrl] = useState<string>(() => real.getUrl() ?? loadUrl());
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
  const targetRef = useRef<Target>(target);

  // One runner per robot; the active one follows the toolbar switch.
  const [checkpoints] = useState(() => new CheckpointTracker<Pose>(level ? pathMm(level) : [], level ? toleranceMm(level) : 0));
  const lastBlockRef = useRef<string | null>(null);
  const offTrackRef = useRef(false);

  const [runners] = useState(() => {
    const { recorder } = s;
    const events: RuntimeEvents = {
      onHighlight: (id) => {
        workspaceRef.current?.highlightBlock(id);
        if (id && id !== lastBlockRef.current) {
          const { kind, args } = blockInfo(workspaceRef.current, id);
          recorder.block(lastBlockRef.current, id, kind, args);
          lastBlockRef.current = id;
        }
      },
      onMove: (m) => recorder.moveEnd(m, moveResult(m.wantMm, m.gotMm, moveToleranceMm(m.wantMm))),
      onStatus: (st, m) => {
        setStatus(st);
        setMessage(m ?? "");
        runningRef.current = st === "running";
        if (st === "finished") judgeFinish();
        if (st !== "running" && st !== "idle" && recorder.currentRun) {
          const last = checkpoints.flush(); // the robot stopped at a checkpoint
          if (last) recorder.checkpoint(last.index, last.pose, last.distanceMm);
          const end: RunEndStatus = offTrackRef.current ? "off_track" : st;
          recorder.end(end, checkpoints.reached);
        }
      },
    };
    return { sim: new ProgramRunner(s.tracked.sim, events), real: new ProgramRunner(s.tracked.real, events) };
  });
  const runner = runners[target];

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

  const stopAll = useCallback(() => {
    runners.sim.stop();
    runners.real.stop();
  }, [runners]);

  // Stop the robots when leaving the page. (The real robot also sends its
  // own stop when the browser tab closes.)
  useEffect(() => stopAll, [stopAll]);

  // The real robot's connection light.
  useEffect(() => real.onStatus(setLink), [real]);

  // Levels are open floor; free play in the simulator gets the arena with walls and a box.
  useEffect(() => {
    fake.setWorld(level ? null : DEFAULT_WORLD);
  }, [fake, level]);

  // Follow the active robot: update the pose, the trail, and check the path.
  useEffect(() => {
    const robot = s.tracked[target];
    return robot.onTelemetry((t) => {
      const p = odometry.update(t, robot.lastLeft, robot.lastRight);
      setPose({ ...p });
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
        runners[target].stop();
      }
    });
  }, [s, target, odometry, runners, tracker, checkpoints]);

  /** Put the robot back at the start and clear the last attempt. */
  const resetAttempt = useCallback(() => {
    stopAll();
    if (targetRef.current === "sim") fake.reset(); // the real robot gets carried back to the start instead
    odometry.reset();
    tracker?.reset();
    checkpoints.reset();
    offTrackRef.current = false;
    lastBlockRef.current = null;
    setPose(ORIGIN);
    setTrail([]);
    setOffTrack(false);
    setResult(null);
    setLog([]);
  }, [stopAll, fake, odometry, tracker, checkpoints]);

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
    if (target === "real" && link !== "connected") {
      setStatus("error");
      setMessage(ASLEEP_MSG);
      return;
    }
    resetAttempt();
    const program = generateProgram(ws);
    setCode(program);
    s.recorder.start(level ? level.id : null, target, level ? pathMm(level) : []);
    runner.run(program);
  };

  const switchTarget = (t: Target) => {
    if (t === target) return;
    stopAll();
    rememberTarget(t);
    targetRef.current = t;
    setTarget(t);
    setStatus("idle");
    setMessage("");
    resetAttempt();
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
        <RunControls
          target={target}
          status={shownStatus}
          link={link}
          onRun={run}
          onStop={stopAll}
          onTargetChange={switchTarget}
        />
      </div>

      <main className="main">
        {fontLoaded ? <BlocklyWorkspace onReady={onReady} options={WORKSPACE_OPTIONS} /> : <div className="blockly-area" />}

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
          {shownMessage && <p className="message">{shownMessage}</p>}
          {level && target === "real" && (
            <p className="reset-note">Put the robot back on the start, facing the same way, before each try.</p>
          )}
          {showArena && (
            <div className="row">
              <button className="btn btn-small" onClick={resetAttempt}>
                ↺ Reset robot
              </button>
            </div>
          )}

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
  return (
    <div className="result result-fail">
      <strong>So close! The robot didn't reach the star.</strong>
      <span>Check how many steps each part of the path needs.</span>
    </div>
  );
}
