import type { RunStatus } from "../runtime/runtime";
import type { ConnectionStatus } from "../robot/esp32Robot";

// The rules behind the Run controls, kept apart from the component so they
// can be tested without a browser.

export type Target = "sim" | "real";

export interface RunState {
  canRun: boolean;
  /** Why Run is disabled, in kid words; empty when it isn't. */
  reason: string;
}

/** The robot is moving: running a program or driving back to the start. */
export function isBusy(status: RunStatus): boolean {
  return status === "running" || status === "rewinding";
}

/**
 * Whether Run can be pressed. STOP is always enabled, so it isn't part of this.
 * `blocked`: the robot stopped on its way back and must be carried to the start first.
 */
export function runState(target: Target, status: RunStatus, link: ConnectionStatus, blocked = false): RunState {
  if (isBusy(status)) return { canRun: false, reason: "The robot is busy. Press STOP first." };
  if (blocked) return { canRun: false, reason: "Put the robot back on the start first." };
  if (target === "real" && link !== "connected") {
    return { canRun: false, reason: "The robot is asleep. Ask your teacher to check it!" };
  }
  return { canRun: true, reason: "" };
}

/** Keys that press STOP: Escape anywhere, space unless the kid is typing. */
export function isStopKey(e: Pick<KeyboardEvent, "key" | "target">): boolean {
  if (e.key === "Escape") return true;
  if (e.key !== " ") return false;
  const el = e.target as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = el?.tagName?.toUpperCase();
  return !(tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable);
}

export interface RunLabel {
  /** Which icon the button shows (RunControls draws it). */
  icon: "play" | "busy" | "back" | "done";
  text: string;
  /** Picks the button's look: ready to run, busy, driving back, or just finished. */
  tone: "go" | "busy" | "back" | "done";
}

/**
 * What the Run button says. It shows the run's state itself (there is no
 * separate status label): running, driving back, done, or ready.
 */
export function runLabel(status: RunStatus, target: Target): RunLabel {
  if (status === "running") return { icon: "busy", text: "Running…", tone: "busy" };
  if (status === "rewinding") return { icon: "back", text: "Going back…", tone: "back" };
  if (status === "finished") return { icon: "done", text: "Done! Run again", tone: "done" };
  return { icon: "play", text: target === "real" ? "Run on robot" : "Run", tone: "go" };
}
