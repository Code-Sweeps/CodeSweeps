import { useCallback, useEffect, useRef, useState } from "react";
import type * as Blockly from "blockly";
import BlocklyWorkspace from "./components/BlocklyWorkspace";
import { generateProgram } from "./blocks/blocks";
import { ProgramRunner, type RunStatus } from "./runtime/runtime";
import { createFakeRobot, type Pose } from "./robot/fakeRobot";
import SimView from "./sim/SimView";
import { DEFAULT_WORLD } from "./sim/world";
import "./App.css";

// Temporary page for the blocks + runtime. The app shell, simulator and real
// robot connection replace the fake robot and the side panel later; they only
// need to pass a different `Robot` into ProgramRunner.

const STATUS_TEXT: Record<RunStatus, string> = {
  idle: "Ready",
  running: "Running…",
  finished: "Done!",
  stopped: "Stopped",
  error: "Oops",
};

export default function App() {
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [message, setMessage] = useState<string>("");
  const [log, setLog] = useState<string[]>([]);
  const [code, setCode] = useState<string>("");
  const [pose, setPose] = useState<Pose>(DEFAULT_WORLD.start);

  // Created once per page. Swap createFakeRobot for the simulator or the
  // real WebSocket robot when those exist; nothing else needs to change.
  const [robot] = useState(() =>
    createFakeRobot({
      world: DEFAULT_WORLD,
      onCommand: (m) => setLog((l) => [...l.slice(-40), m]),
    }),
  );
  useEffect(() => {
    // The fake robot lives as long as the page, so it isn't disposed here
    // (React StrictMode runs effects twice in dev and would kill it).
    return robot.onTelemetry(() => setPose(robot.getPose()));
  }, [robot]);

  const [runner] = useState(
    () =>
      new ProgramRunner(robot, {
        onHighlight: (id) => workspaceRef.current?.highlightBlock(id),
        onStatus: (s, m) => {
          setStatus(s);
          setMessage(m ?? "");
        },
      }),
  );

  const onReady = useCallback((ws: Blockly.WorkspaceSvg) => {
    workspaceRef.current = ws;
  }, []);

  const run = () => {
    if (!workspaceRef.current) return;
    const program = generateProgram(workspaceRef.current);
    setCode(program);
    setLog([]);
    runner.run(program);
  };

  const reset = () => {
    runner.stop();
    robot.reset();
    setPose(robot.getPose());
    setLog([]);
  };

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

      <main className="main">
        <BlocklyWorkspace onReady={onReady} />

        <aside className="panel">
          {message && <p className="message">{message}</p>}

          <h2>Simulator</h2>
          <SimView robot={robot} />
          <p className="pose">
            x {(pose.x / 10).toFixed(0)} cm · y {(pose.y / 10).toFixed(0)} cm · facing{" "}
            {(((pose.heading % 360) + 360) % 360).toFixed(0)}°
          </p>
          <div className="row">
            <button className="btn btn-small" onClick={reset}>
              Reset robot
            </button>
            <button className="btn btn-small" onClick={() => robot.bump("both")}>
              Pretend bump
            </button>
          </div>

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
