import type { Overlay } from "../frames/CameraView";
import type { FrameResult } from "./types";

// What to draw on the live camera. Orange is Teach and blue is Run, the same
// colours as the architecture diagram.

/** Teach: the hand, and a box round the object it holds. */
export function teachOverlay(view: FrameResult | null, name: string): Overlay {
  if (!view) return { boxes: [], points: [] };
  return {
    boxes: view.held ? [{ ...view.held.box, label: name || "in your hand", tone: "teach" }] : [],
    points: view.hands.flat(),
  };
}

/** Run: a box round each taught variable the robot can see. */
export function runOverlay(view: FrameResult | null): Overlay {
  if (!view) return { boxes: [], points: [] };
  return {
    boxes: view.sightings.map((s) => ({
      ...s.box,
      label: `${s.variable} ${Math.round(s.confidence * 100)}%`,
      tone: "run" as const,
    })),
    points: [],
  };
}
