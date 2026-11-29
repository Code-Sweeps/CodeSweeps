import { useEffect } from "react";
import type { RunStatus } from "../runtime/runtime";
import { isStopKey, runLabel, runState, type Target } from "./runControlsLogic";
import { STATUS_LABEL, type ConnectionStatus } from "../robot/esp32Robot";
import "./RunControls.css";

// The Run controls for the top bar: a big green Run, a big red STOP that is
// never disabled, and which robot the program runs on. The Run button shows the
// run's state itself (running, going back, done), so there's no status label;
// a hidden live region still announces it to screen readers.
//
// - The simulator is the default, and Run works there whenever no program is running.
// - Only the teacher picks the real robot (Teacher corner, #41); kids see which
//   one is on but can't switch it here. Run is disabled while the real robot
//   isn't connected.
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
}

export default function RunControls({ target, status, link, blocked = false, onRun, onStop }: RunControlsProps) {
  const { canRun, reason } = runState(target, status, link, blocked);
  const label = runLabel(status, target);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isStopKey(e)) return;
      e.preventDefault(); // space would otherwise also press a focused button
      onStop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStop]);

  return (
    <div className="run-controls">
      <span className="visually-hidden" role="status">
        {STATUS_TEXT[status]}
      </span>

      {/* Which robot: set by the teacher, shown here, not switchable by kids. */}
      {target === "real" ? (
        <span className={`link link-${link}`} title="Your teacher chose the real robot">
          <span className="dot" aria-hidden /> 🤖 {STATUS_LABEL[link]}
        </span>
      ) : (
        <span className="robot-badge" title="Your teacher chose the simulator">
          🖥 Simulator
        </span>
      )}

      <button
        className={`btn btn-run run-btn run-btn-go run-${label.tone}`}
        onClick={onRun}
        disabled={!canRun}
        aria-description={reason || undefined}
      >
        <span aria-hidden>{label.icon}</span> {label.text}
      </button>
      <button className="btn btn-stop run-btn run-btn-stop" onClick={onStop}>
        <span aria-hidden>■</span> STOP
      </button>
    </div>
  );
}
