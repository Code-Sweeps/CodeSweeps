import { NOTHING, NearestExamples } from "./classifier";
import { area, squareAround } from "./geometry";
import { HeldTracker, WORN_LABELS } from "./handheld";
import type { Frame, VisionModels } from "./models";
import type { Box, CaptureResult, Detection, FrameResult, LabelInfo, Sighting } from "./types";

// The vision module's brain: what is in the student's hand (Teach, step T4),
// and which taught variable is in view (Run, step R3).
//
// It keeps feature vectors only, in memory. Frames are read and dropped.

export const TEACH = {
  /** Extra room round a detector box when cropping, as a fraction of its longer side. */
  cropPad: 0.1,
  /** Resolution of the extra far-away copy of each picture, relative to the crop. */
  farShrink: 0.4,
  /** A new picture this similar to a saved one is a duplicate: the object hasn't turned. */
  duplicateSimilarity: 0.95,
  /** After this many duplicates in a row, save anyway. A plain ball looks the same from every side. */
  maxSkips: 4,
};

/** Most detector boxes checked against the saved examples per frame. */
export const MAX_PROPOSALS = 6;
/** Most vectors kept for the empty room. */
export const NOTHING_LIMIT = 60;

/**
 * Fixed regions to check when a variable was taught without a detector box:
 * the whole frame, the four corners and the middle.
 */
export function searchWindows(): Box[] {
  const s = 0.6;
  const far = 1 - s;
  return [
    { x: 0, y: 0, w: 1, h: 1 },
    { x: 0, y: 0, w: s, h: s },
    { x: far, y: 0, w: s, h: s },
    { x: 0, y: far, w: s, h: s },
    { x: far, y: far, w: s, h: s },
    { x: far / 2, y: far / 2, w: s, h: s },
  ];
}

export type AnalyseOptions = {
  /** Look for a hand and what it holds, for the Teach panel's live view. */
  teach?: boolean;
  /** Look for taught variables, for the runtime and the "robot sees" readout. */
  recognise?: boolean;
  /** Save the held object as an example of this variable. */
  capture?: string | null;
  /** Clock in ms, for following a held object between frames. */
  now: number;
};

type Proposal = { box: Box; crop: Box };

export class VisionEngine {
  private readonly models: VisionModels;
  private readonly examples = new NearestExamples();
  private readonly tracker = new HeldTracker();
  /** Pictures taken per variable, as the student counts them. */
  private readonly pictures = new Map<string, number>();
  /** Variables with at least one picture taken from the box round the hand. */
  private readonly handTaught = new Set<string>();
  private skips = 0;

  constructor(models: VisionModels) {
    this.models = models;
  }

  /** Taught variables and how many pictures each has. Never includes the nothing class. */
  labels(): LabelInfo[] {
    return this.examples.labels().map((name) => ({ name, count: this.pictures.get(name) ?? 0 }));
  }

  get nothingCount(): number {
    return this.examples.count(NOTHING);
  }

  clearLabel(name: string): void {
    this.examples.remove(name);
    this.pictures.delete(name);
    this.handTaught.delete(name);
  }

  clearAll(): void {
    this.examples.clear();
    this.pictures.clear();
    this.handTaught.clear();
    this.tracker.reset();
  }

  /** Look at one frame. The frame is not kept. */
  analyse(frame: Frame, opts: AnalyseOptions): FrameResult {
    const result: FrameResult = {
      hands: [],
      held: null,
      sightings: [],
      prediction: { variable: null, confidence: 0 },
      capture: null,
    };
    const teaching = Boolean(opts.teach || opts.capture);
    const recognising = Boolean(opts.recognise) && this.examples.labels().length > 0;
    if (!teaching && !recognising) return result;

    const detections = this.models.objects(frame);

    if (teaching) {
      const hands = this.models.hands(frame);
      result.hands = hands.map((h) => h.landmarks);
      result.held = this.tracker.update(hands, detections, opts.now);
      if (opts.capture) result.capture = this.save(opts.capture, frame, hands.length > 0, result);
    }

    if (recognising) {
      result.sightings = this.recognise(frame, detections);
      const best = result.sightings[0];
      if (best) result.prediction = { variable: best.variable, confidence: best.confidence };
    }
    return result;
  }

  /**
   * Learn the empty room: everything in these frames is "nothing". Call it
   * once at start-up with nobody and no taught object in front of the camera.
   * Returns how many vectors the nothing class now holds.
   */
  captureNothing(frames: Frame[]): number {
    for (const frame of frames) {
      for (const p of this.proposals(this.models.objects(frame), true)) {
        if (this.nothingCount >= NOTHING_LIMIT) return this.nothingCount;
        this.examples.add(NOTHING, this.models.embed(frame, p.crop));
      }
    }
    return this.nothingCount;
  }

  private save(name: string, frame: Frame, handInView: boolean, result: FrameResult): CaptureResult {
    const held = result.held;
    if (!held) return { saved: false, name, reason: handInView ? "no-object" : "no-hand" };

    const crop = squareAround(held.box, TEACH.cropPad);
    const vector = this.models.embed(frame, crop);
    const seen = this.examples.nearestSimilarity(name, vector);
    if (seen >= TEACH.duplicateSimilarity && this.skips < TEACH.maxSkips) {
      this.skips++;
      return { saved: false, name, reason: "duplicate" };
    }
    this.skips = 0;
    this.examples.add(name, vector);
    this.examples.add(name, this.models.embed(frame, crop, TEACH.farShrink));
    if (held.source === "hand") this.handTaught.add(name);
    const count = (this.pictures.get(name) ?? 0) + 1;
    this.pictures.set(name, count);
    return { saved: true, name, count };
  }

  /** Regions of the frame worth comparing with the saved examples. */
  private proposals(detections: Detection[], withWindows: boolean): Proposal[] {
    const boxes: Proposal[] = detections
      .filter((d) => !WORN_LABELS.has(d.label))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_PROPOSALS)
      .map((d) => ({ box: d.box, crop: squareAround(d.box, TEACH.cropPad) }));
    if (withWindows) for (const w of searchWindows()) boxes.push({ box: w, crop: w });
    return boxes;
  }

  /** Taught variables in view, best match first, each variable once. */
  private recognise(frame: Frame, detections: Detection[]): Sighting[] {
    const best = new Map<string, { sighting: Sighting; similarity: number }>();
    for (const p of this.proposals(detections, this.handTaught.size > 0)) {
      const match = this.examples.classify(this.models.embed(frame, p.crop));
      if (match.variable === null) continue;
      const prev = best.get(match.variable);
      const closer =
        !prev ||
        match.similarity > prev.similarity + 1e-6 ||
        // The same score from two regions: the smaller one says more about where it is.
        (Math.abs(match.similarity - prev.similarity) <= 1e-6 && area(p.box) < area(prev.sighting.box));
      if (closer) {
        best.set(match.variable, {
          sighting: { variable: match.variable, confidence: match.confidence, box: p.box },
          similarity: match.similarity,
        });
      }
    }
    return [...best.values()].sort((a, b) => b.similarity - a.similarity).map((b) => b.sighting);
  }
}
