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

/** Whether Run can be pressed. STOP is always enabled, so it isn't part of this. */
export function runState(target: Target, status: RunStatus, link: ConnectionStatus): RunState {
  if (status === "running") return { canRun: false, reason: "The robot is busy. Press STOP first." };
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

/** Switch robots. A running program is stopped first, never carried across. */
export function chooseTarget(
  current: Target,
  next: Target,
  status: RunStatus,
  onStop: () => void,
  onTargetChange: (t: Target) => void,
): void {
  if (next === current) return;
  if (status === "running") onStop();
  onTargetChange(next);
}
