import { useCallback, useEffect, useRef, useState } from "react";
import type * as Blockly from "blockly";
import BlocklyWorkspace from "../blocks/BlocklyWorkspace";
import { generateProgram } from "../blocks/blocks";
import { ProgramRunner, type RunStatus, type RuntimeEvents } from "../runtime/runtime";
import { createFakeRobot, type Pose } from "../robot/fakeRobot";
import { createWsRobot, STATUS_LABEL, type ConnectionStatus } from "../robot/wsRobot";
import SimView from "./SimView";
import { DEFAULT_WORLD } from "../robot/simWorld";
import "./App.css";

// Temporary page for the blocks + runtime + simulator + real robot link.
// The proper app shell (layout, Code/Teach, teacher setup, levels) replaces it.

const STATUS_TEXT: Record<RunStatus, string> = {
  idle: "Ready",
  running: "Running…",
  finished: "Done!",
  stopped: "Stopped",
  error: "Oops",
};

type Mode = "sim" | "real";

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
  const [message, setMessage] = useState<string>("");
  const [log, setLog] = useState<string[]>([]);
  const [code, setCode] = useState<string>("");
  const [pose, setPose] = useState<Pose>(DEFAULT_WORLD.start);
  const [mode, setMode] = useState<Mode>("sim");
  const [url, setUrl] = useState<string>(loadUrl);
  const [link, setLink] = useState<ConnectionStatus>("off");

  // Both robots live as long as the page (React StrictMode runs effects twice
  // in dev, so they're not disposed in an effect cleanup).
  const [robots] = useState(() => {
    const onCommand = (m: string) => setLog((l) => [...l.slice(-40), m]);
    return {
      sim: createFakeRobot({ world: DEFAULT_WORLD, onCommand }),
      real: createWsRobot({ onCommand }),
    };
  });
  const sim = robots.sim;
  const real = robots.real;

  useEffect(() => sim.onTelemetry(() => setPose(sim.getPose())), [sim]);
  useEffect(() => real.onStatus(setLink), [real]);
  useEffect(() => {
    // Leaving the page: tell the real robot to stop rather than wait for its watchdog.
    const bye = () => real.disconnect();
    window.addEventListener("beforeunload", bye);
    return () => window.removeEventListener("beforeunload", bye);
  }, [real]);

  // One runner per robot; the active one follows the mode switch.
  const [runners] = useState(() => {
    const events: RuntimeEvents = {
      onHighlight: (id) => workspaceRef.current?.highlightBlock(id),
      onStatus: (s, m) => {
        setStatus(s);
        setMessage(m ?? "");
      },
    };
    return { sim: new ProgramRunner(robots.sim, events), real: new ProgramRunner(robots.real, events) };
  });
  const runner = runners[mode];

  const onReady = useCallback((ws: Blockly.WorkspaceSvg) => {
    workspaceRef.current = ws;
  }, []);

  const run = () => {
    if (!workspaceRef.current) return;
    if (mode === "real" && link !== "connected") {
      setStatus("error");
      setMessage(ASLEEP_MSG);
      return;
    }
    const program = generateProgram(workspaceRef.current);
    setCode(program);
    setLog([]);
    runner.run(program);
  };

  const stopAll = () => {
    runners.sim.stop();
    runners.real.stop();
  };

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    stopAll();
    setStatus("idle");
    setMessage("");
    setMode(m);
  };

  const reset = () => {
    runners.sim.stop();
    sim.reset();
    setPose(sim.getPose());
    setLog([]);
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

      <main className="main">
        <BlocklyWorkspace onReady={onReady} />

        <aside className="panel">
          {shownMessage && <p className="message">{shownMessage}</p>}

          {mode === "sim" ? (
            <>
              <h2>Simulator</h2>
              <SimView robot={sim} />
              <p className="pose">
                x {(pose.x / 10).toFixed(0)} cm · y {(pose.y / 10).toFixed(0)} cm · facing{" "}
                {(((pose.heading % 360) + 360) % 360).toFixed(0)}°
              </p>
              <div className="row">
                <button className="btn btn-small" onClick={reset}>
                  Reset robot
                </button>
                <button className="btn btn-small" onClick={() => sim.bump("both")}>
                  Pretend bump
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>Robot connection</h2>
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
                  <button
                    className="btn btn-small"
                    type="button"
                    disabled={!linkOk}
                    onClick={() => real.sound(0)}
                  >
                    ♪ Beep
                  </button>
                </div>
              </form>
              <p className="hint">
                Testing without the robot? In <code>shared/</code>, run <code>npm run fake-esp32</code>,
                then connect to <code>localhost</code>.
              </p>
            </>
          )}

          <h2>Commands sent</h2>
          <ol className="log">
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>

          <details>
            <summary>Generated code</summary>
            <pre className="code">{code || "(press Run)"}</pre>
          </details>
        </aside>
      </main>
    </div>
  );
}
