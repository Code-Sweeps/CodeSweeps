import { useEffect } from "react";
import { BackToStart, Done, Play, Stop } from "../app/icons";
import type { RunStatus } from "../runtime/runtime";
import { unlockSongs } from "../robot/songs";
import { isStopKey, runLabel, runState, type Target } from "./runControlsLogic";
import type { ConnectionStatus } from "../robot/esp32Robot";
import "./RunControls.css";

// The Run controls for the play page's toolbar: a big green Run and a big red
// STOP that is never disabled. The Run button shows the run's state itself
// (a spinner while running, going back, done), so there's no status label;
// a hidden live region still announces it to screen readers. Whether the robot
// is connected is shown in the site's top bar (ConnectionPill).
//
// - The simulator is the default, and Run works there whenever no program is running.
// - Only the teacher picks the real robot (Teacher corner, #41). Run is
//   disabled while the real robot is the target and isn't connected.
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

      <button
        className={`btn btn-run run-btn run-btn-go run-${label.tone}`}
        onClick={() => {
          unlockSongs();
          onRun();
        }}
        disabled={!canRun}
        aria-description={reason || undefined}
      >
        {label.tone === "busy" ? <span className="spinner" aria-hidden /> : <RunIcon icon={label.icon} />}{" "}
        {label.text}
      </button>
      <button className="btn btn-stop run-btn run-btn-stop" onClick={onStop}>
        <Stop aria-hidden /> STOP
      </button>
    </div>
  );
}

function RunIcon({ icon }: { icon: "play" | "busy" | "back" | "done" }) {
  if (icon === "back") return <BackToStart aria-hidden />;
  if (icon === "done") return <Done aria-hidden />;
  return <Play aria-hidden />;
}
