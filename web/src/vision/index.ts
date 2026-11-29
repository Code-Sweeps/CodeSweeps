import type { Frame } from "./models";
import { vision } from "./store";
import type { CaptureResult, LabelInfo, VisionResult } from "./types";

// The vision module's public face (WS2-3). One store for the whole tab, in
// memory only: reload the page and every taught variable is gone.
//
//   import { addExample, listLabels, onPrediction } from "../vision";
//
//   listLabels();                       // [{ name: "water_bottle", count: 15 }]
//   const off = onPrediction((p) => {   // { variable: "water_bottle", confidence: 1 }
//     if (p.variable === "water_bottle") robot.stop();
//   });
//   off();                              // the models stop when nobody listens

/** Step T4: save what the student is holding in `frame` as an example of `name`. */
export const addExample = (name: string, frame: Frame): Promise<CaptureResult> => vision().addExample(name, frame);

/** Taught variables and their picture counts, for the Teach panel and the block editor. */
export const listLabels = (): LabelInfo[] => vision().listLabels();

export const clearLabel = (name: string): Promise<void> => vision().clearLabel(name);

/** The teacher's "reset session". */
export const clearAll = (): Promise<void> => vision().clearAll();

/** Learn the empty room, once at start-up, so the robot can see "nothing". */
export const captureNothing = (frames: Frame[]): Promise<number> => vision().captureNothing(frames);

/** Step R3: called with `{ variable, confidence }` for each new frame, until unsubscribed. */
export const onPrediction = (cb: (p: VisionResult) => void): (() => void) => vision().onPrediction(cb);

/** Called whenever a variable is taught, grows or is deleted. */
export const onLabelsChanged = (cb: () => void): (() => void) => vision().onLabelsChanged(cb);

export { useLabels, useVisionStatus, useVisionView } from "./hooks";
export { vision } from "./store";
export { runOverlay, teachOverlay } from "./overlay";
export type { CaptureResult, FrameResult, LabelInfo, Sighting, VisionResult } from "./types";
