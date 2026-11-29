import { useEffect, useState, useSyncExternalStore } from "react";
import type { ViewMode, VisionStatus } from "./client";
import { vision } from "./store";
import type { FrameResult, LabelInfo } from "./types";

/** The taught variables, re-rendering when one is taught, grows or is deleted. */
export function useLabels(): LabelInfo[] {
  const read = () => vision().listLabels();
  return useSyncExternalStore((cb) => vision().onLabelsChanged(cb), read, read);
}

/** Whether the models are loaded, and why not if they failed. */
export function useVisionStatus(): { status: VisionStatus; error: string | null } {
  const read = () => vision().status;
  const status = useSyncExternalStore((cb) => vision().onStatus(cb), read, read);
  return { status, error: status === "error" ? vision().error : null };
}

/**
 * What the vision module sees in the newest frame, for drawing boxes. The
 * models run only while a component using this is on screen and `enabled`.
 */
export function useVisionView(mode: ViewMode, enabled = true): FrameResult | null {
  const [view, setView] = useState<FrameResult | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const off = vision().onView(mode, setView);
    return () => {
      off();
      setView(null);
    };
  }, [mode, enabled]);
  return view;
}
