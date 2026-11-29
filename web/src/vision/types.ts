// Shapes shared by the vision worker and the page. Everything here is plain
// data (numbers and strings), so it can cross the worker boundary as is.

export type Point = { x: number; y: number };
export type Point3 = { x: number; y: number; z: number };

/** A rectangle in frame coordinates: 0 to 1, origin at the top left. */
export type Box = { x: number; y: number; w: number; h: number };

/** One hand: 21 landmarks in frame coordinates, and the same in metres around the hand. */
export type Hand = { landmarks: Point[]; world?: Point3[] };

/** One object box from the detector. Its label is only used to skip people. */
export type Detection = { box: Box; label: string; score: number };

/** The thing in the student's hand. `hand` means the detector saw no object, so the box is around the hand. */
export type Held = { box: Box; source: "detector" | "hand"; score: number };

/** The planning doc's vision result (OVERVIEW.md, Interfaces). */
export type VisionResult = { variable: string | null; confidence: number };

/** A taught variable the robot can see right now, and where. */
export type Sighting = { variable: string; confidence: number; box: Box };

export type LabelInfo = { name: string; count: number };

export type CaptureResult =
  | { saved: true; name: string; count: number }
  | { saved: false; name: string; reason: "no-hand" | "no-object" | "duplicate" };

/** What the vision module found in one frame. */
export type FrameResult = {
  /** Hand landmarks, when the frame was checked for a held object. */
  hands: Point[][];
  held: Held | null;
  /** Taught variables in view, when the frame was checked against them. */
  sightings: Sighting[];
  prediction: VisionResult;
  capture: CaptureResult | null;
};
