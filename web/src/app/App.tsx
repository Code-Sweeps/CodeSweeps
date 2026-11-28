import { useCallback, useEffect, useRef, useState } from "react";
import * as Blockly from "blockly";
import BlocklyWorkspace from "../blocks/BlocklyWorkspace";
import { generateProgram } from "../blocks/blocks";
import { starterProgram } from "../blocks/toolbox";
import { DEFAULT_CONFIG, ProgramRunner, type RunStatus, type RuntimeEvents } from "../runtime/runtime";
import { createFakeRobot, type Pose } from "../robot/fakeRobot";
import { createWsRobot, STATUS_LABEL, type ConnectionStatus } from "../robot/wsRobot";
import { DEFAULT_WORLD } from "../robot/simWorld";
import SimView from "./SimView";
import TrackView from "../levels/TrackView";
import { emptyProgram, toolboxFor } from "../levels/toolbox";
import { Odometry, withCommandTracking } from "../levels/odometry";
import { LEVELS, pathMm, toleranceMm } from "../levels/levels";
import { PathTracker, type Pt } from "../levels/pathTracker";
import type { Level } from "../levels/types";
import "./App.css";

// Temporary page wiring blocks, runtime, levels, the simulator and the real
// robot link together. The proper app shell (Code/Teach, teacher setup) replaces it.
//
// Where the robot's position comes from:
// - Levels (both modes) and free play on the real robot: odometry from the
//   wheel encoders, drawn by TrackView. Same code for both robots.
// - Free play in the simulator: the simulator's own pose, drawn by SimView in
//   an arena with walls and a box to bump into.

const STATUS_TEXT: Record<RunStatus, string> = {
  idle: "Ready",
  running: "Running…",
  finished: "Done!",
  stopped: "Stopped",
  error: "Oops",
};

type Mode = "sim" | "real";

type Result =
  | { kind: "success"; bonus: boolean; blocks: number; bonusBlocks?: number }
  | { kind: "off" }
  | { kind: "missed" }
  | null;

const ORIGIN: Pose = { x: 0, y: 0, heading: 0 };
const ASLEEP_MSG = "The robot is asleep. Ask your teacher to check it!";

/** ESP32 in access-point mode is 192.168.4.1; on our router it gets another address. */
const DEFAULT_ESP32_URL = "ws://192.168.4.1:81";
const URL_KEY = "roomba.esp32Url";

function loadUrl(): string {
  try {
    return localStorage.getItem(URL_KEY) || DEFAULT_ESP32_URL;
  } catch {
    return DEFAULT_ESP32_URL;
  }
}
function saveUrl(url: string) {
  try {
    localStorage.setItem(URL_KEY, url);
  } catch {
    /* private window etc.: just don't remember it */
  }
}

/** Accept "192.168.4.1", "192.168.4.1:81" or a full ws:// URL. */
function normaliseUrl(input: string): string {
  let u = input.trim();
  if (!/^wss?:\/\//.test(u)) u = `ws://${u}`;
  if (!/:\d+(\/|$)/.test(u.replace(/^wss?:\/\//, ""))) u = u.replace(/\/?$/, ":81");
  return u;
}

export default function App() {
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [message, setMessage] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<Mode>("sim");
  const [url, setUrl] = useState<string>(loadUrl);
  const [link, setLink] = useState<ConnectionStatus>("off");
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
  const modeRef = useRef<Mode>(mode);

  // Both robots live as long as the page (React StrictMode runs effects twice
  // in dev, so they're not disposed in an effect cleanup). Each is wrapped to
  // remember the last wheel speeds, which odometry needs.
  const [robots] = useState(() => {
    const onCommand = (m: string) => setLog((l) => [...l.slice(-40), m]);
    const sim = createFakeRobot({ onCommand });
    const real = createWsRobot({ onCommand });
    return { sim, real, tracked: { sim: withCommandTracking(sim), real: withCommandTracking(real) } };
  });
  const { sim, real } = robots;
  const [odometry] = useState(() => new Odometry());

  // One runner per robot; the active one follows the mode switch.
  const [runners] = useState(() => {
    const events: RuntimeEvents = {
      onHighlight: (id) => workspaceRef.current?.highlightBlock(id),
      onStatus: (s, m) => {
        setStatus(s);
        setMessage(m ?? "");
        runningRef.current = s === "running";
        if (s === "finished") judgeFinish();
      },
    };
    return {
      sim: new ProgramRunner(robots.tracked.sim, events),
      real: new ProgramRunner(robots.tracked.real, events),
    };
  });
  const runner = runners[mode];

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

  // Follow the active robot: update the pose, the trail, and check the path.
  useEffect(() => {
    const follow = (which: Mode) => {
      const robot = robots.tracked[which];
      return robot.onTelemetry((t) => {
        if (modeRef.current !== which) return;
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
          runners[which].stop();
        }
      });
    };
    const offSim = follow("sim");
    const offReal = follow("real");
    return () => {
      offSim();
      offReal();
    };
  }, [robots, odometry, runners]);

  useEffect(() => real.onStatus(setLink), [real]);
  useEffect(() => {
    // Leaving the page: tell the real robot to stop rather than wait for its watchdog.
    const bye = () => real.disconnect();
    window.addEventListener("beforeunload", bye);
    return () => window.removeEventListener("beforeunload", bye);
  }, [real]);

  const stopAll = useCallback(() => {
    runners.sim.stop();
    runners.real.stop();
  }, [runners]);

  /** Put the robot back at the start and clear the last attempt. */
  const resetAttempt = useCallback(() => {
    stopAll();
    if (modeRef.current === "sim") sim.reset(); // the real robot gets carried back instead
    odometry.reset();
    trackerRef.current?.reset();
    setPose(ORIGIN);
    setTrail([]);
    setOffTrack(false);
    setResult(null);
    setLog([]);
  }, [stopAll, sim, odometry]);

  const openLevel = useCallback(
    (index: number | null) => {
      const lvl = index === null ? null : LEVELS[index];
      setLevelIndex(index);
      levelRef.current = lvl;
      trackerRef.current = lvl ? new PathTracker(pathMm(lvl), toleranceMm(lvl)) : null;
      // Levels are open floor; free play gets the arena with walls and a box.
      sim.setWorld(lvl ? null : DEFAULT_WORLD);
      resetAttempt();
      setCode("");
      const ws = workspaceRef.current;
      if (ws) {
        ws.updateToolbox(toolboxFor(lvl ? lvl.blocks : null));
        ws.clear();
        Blockly.serialization.workspaces.load(lvl ? emptyProgram : starterProgram, ws);
      }
    },
    [resetAttempt, sim],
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
    if (mode === "real" && link !== "connected") {
      setStatus("error");
      setMessage(ASLEEP_MSG);
      return;
    }
    // Each level attempt starts from the start; free play carries on from where the robot is.
    if (level) resetAttempt();
    else {
      setTrail([]);
      setResult(null);
      setLog([]);
    }
    const program = generateProgram(ws);
    setCode(program);
    runner.run(program);
  };

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    stopAll();
    modeRef.current = m;
    setMode(m);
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

  const path = level ? pathMm(level) : null;
  const showArena = mode === "sim" && !level;

  return (
    <div className="app">
      <header className="topbar">
        <h1>Roomba Coder</h1>
        <span className={`status status-${shownStatus}`}>{STATUS_TEXT[shownStatus]}</span>
        <div className="spacer" />

        <div className="mode-switch" role="radiogroup" aria-label="Where the program runs">
          <button
            role="radio"
            aria-checked={mode === "sim"}
            className={mode === "sim" ? "on" : ""}
            onClick={() => switchMode("sim")}
          >
            🖥 Simulator
          </button>
          <button
            role="radio"
            aria-checked={mode === "real"}
            className={mode === "real" ? "on" : ""}
            onClick={() => switchMode("real")}
          >
            🤖 Real robot
          </button>
        </div>
        {mode === "real" && (
          <span className={`link link-${link}`} title={real.getUrl() ?? ""}>
            <span className="dot" aria-hidden /> {STATUS_LABEL[link]}
          </span>
        )}

        <button className="btn btn-run" onClick={run} disabled={status === "running"}>
          ▶ Run
        </button>
        <button className="btn btn-stop" onClick={stopAll}>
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
          {shownMessage && <p className="message">{shownMessage}</p>}

          {mode === "real" && (
            <form
              className="connect"
              onSubmit={(e) => {
                e.preventDefault();
                connect();
              }}
            >
              <label htmlFor="esp32-url">ESP32 address</label>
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
                Testing without the robot? In <code>shared/</code>, run <code>npm run fake-esp32</code>, then
                connect to <code>localhost</code>.
              </p>
            </form>
          )}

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

          {showArena ? (
            <>
              <SimView robot={sim} />
              <div className="row">
                <button className="btn btn-small" onClick={resetAttempt}>
                  ↺ Reset robot
                </button>
              </div>
            </>
          ) : (
            <TrackView
              path={path}
              toleranceMm={level ? toleranceMm(level) : 0}
              stepMm={DEFAULT_CONFIG.stepMm}
              pose={pose}
              trail={trail}
              offTrack={offTrack}
            />
          )}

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

          <details className="debug">
            <summary>For grown-ups: commands and code</summary>
            <p className="pose">
              x {(pose.x / 10).toFixed(0)} cm · y {(pose.y / 10).toFixed(0)} cm · facing{" "}
              {(((pose.heading % 360) + 360) % 360).toFixed(0)}° (from the wheel encoders)
            </p>
            {mode === "sim" && (
              <button className="btn btn-small" onClick={() => sim.bump("both")}>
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
