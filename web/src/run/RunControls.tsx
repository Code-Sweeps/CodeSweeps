import { useEffect } from "react";
import type { RunStatus } from "../runtime/runtime";
import { chooseTarget, isStopKey, runState, type Target } from "./runControlsLogic";
import { STATUS_LABEL, type ConnectionStatus } from "../robot/esp32Robot";
import "./RunControls.css";

// The Run controls for the top bar: a big green Run, a big red STOP that is
// never disabled, and where the program runs (simulator or real robot).
//
// - The simulator is the default, and Run works there whenever no program is running.
// - The real robot is a deliberate switch, and Run is disabled while it isn't connected.
// - STOP stops whichever robot is running. Escape and space also press it.

export type { Target };

const STATUS_TEXT: Record<RunStatus, string> = {
  idle: "Ready",
  running: "Running…",
  rewinding: "Going back…",
  finished: "Done!",
  stopped: "Stopped",
  error: "Oops",
};

export interface RunControlsProps {
  target: Target;
  /** Runner status. */
  status: RunStatus;
  /** The real robot's connection. Only matters when `target` is "real". */
  link: ConnectionStatus;
  /** Run is off until the robot is carried back to the start. */
  blocked?: boolean;
  onRun(): void;
  onStop(): void;
  onTargetChange(target: Target): void;
}

export default function RunControls({ target, status, link, blocked = false, onRun, onStop, onTargetChange }: RunControlsProps) {
  const { canRun, reason } = runState(target, status, link, blocked);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isStopKey(e)) return;
      e.preventDefault(); // space would otherwise also press a focused button
      onStop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStop]);

  const choose = (t: Target) => chooseTarget(target, t, status, onStop, onTargetChange);

  return (
    <div className="run-controls">
      <span className={`status status-${status}`} role="status">
        {STATUS_TEXT[status]}
      </span>

      <div className="mode-switch" role="radiogroup" aria-label="Where the program runs">
        <button role="radio" aria-checked={target === "sim"} className={target === "sim" ? "on" : ""} onClick={() => choose("sim")}>
          🖥 Simulator
        </button>
        <button role="radio" aria-checked={target === "real"} className={target === "real" ? "on" : ""} onClick={() => choose("real")}>
          🤖 Real robot
        </button>
      </div>

      {target === "real" && (
        <span className={`link link-${link}`}>
          <span className="dot" aria-hidden /> {STATUS_LABEL[link]}
        </span>
      )}

      <button className="btn btn-run run-btn run-btn-go" onClick={onRun} disabled={!canRun} aria-description={reason || undefined}>
        <span aria-hidden>▶</span> {target === "real" ? "Run on robot" : "Run"}
      </button>
      <button className="btn btn-stop run-btn run-btn-stop" onClick={onStop}>
        <span aria-hidden>■</span> STOP
      </button>
    </div>
  );
}
