import { area, boundsOf, distToBox, expand, iou } from "./geometry";
import type { Detection, Hand, Held, Point3 } from "./types";

// Which object is in the student's hand?
//
// The hand model gives 21 landmarks per hand and the detector gives boxes for
// things in view. An object counts as held when fingertips touch its box, the
// thumb or index finger among them. So a shirt, glasses or a poster behind the
// student is never picked: nothing grips it. The detector's label is not trusted (it calls a cup a "remote"); it is
// only used to skip boxes for people and what they wear.
//
// The numbers below were set from real frames (see handheld.fixtures.ts). Tune
// them on the demo floor.

export const GRIP = {
  /** Detector boxes below this score are ignored. */
  minScore: 0.2,
  /** A fingertip touches a box when it is within this fraction of the hand's size. */
  tipReach: 0.15,
  /** How many fingertips must touch the box. */
  minTips: 2,
  /** A box this many times bigger than the hand is furniture, not something held. */
  maxAreaRatio: 6,
  /** Finger length over knuckle distance, in 3D. Above this the hand is open and empty. */
  openCurl: 1.5,
  /** How far the fallback box reaches past the hand, as a fraction of its size. */
  handPad: 0.35,
  /** Keep following a held object this long after the hand was last seen on it, ms. */
  holdMs: 800,
  /** How much a box must overlap the held one to count as the same object. */
  followIou: 0.4,
};

/** Detector labels for people and clothing. They are worn or attached, never held. */
export const WORN_LABELS = new Set(["person", "tie"]);

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const FINGERTIPS = [THUMB_TIP, INDEX_TIP, 12, 16, 20];
/** Fingertip and knuckle of the four fingers (not the thumb). */
const FINGERS: Array<[tip: number, knuckle: number]> = [
  [8, 5],
  [12, 9],
  [16, 13],
  [20, 17],
];

function dist3(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * True for a flat, open hand. Fingers stretched out reach about 1.6 times as
 * far from the wrist as their knuckles; fingers curled round an object reach
 * 0.9 to 1.4 times. Needs the 3D landmarks: in the 2D picture a hand pointing
 * at the camera looks curled either way.
 */
export function isOpenHand(hand: Hand): boolean {
  const w = hand.world;
  if (!w || w.length < 21) return false;
  let curl = 0;
  for (const [tip, knuckle] of FINGERS) {
    curl += dist3(w[tip]!, w[WRIST]!) / Math.max(1e-6, dist3(w[knuckle]!, w[WRIST]!));
  }
  return curl / FINGERS.length >= GRIP.openCurl;
}

/**
 * The object held in one of `hands`, or null.
 *
 * First choice: a detector box that at least two fingertips touch, one of them
 * the thumb or index finger. Fallback,
 * when the detector boxed nothing there: a box round a hand whose fingers are
 * curled, which holds the object and the hand together.
 */
export function pickHeld(hands: Hand[], detections: Detection[]): Held | null {
  let best: Held | null = null;
  for (const hand of hands) {
    if (hand.landmarks.length < 21) continue;
    const handBox = boundsOf(hand.landmarks);
    const handArea = area(handBox);
    const reach = Math.sqrt(handArea) * GRIP.tipReach;
    for (const det of detections) {
      if (WORN_LABELS.has(det.label) || det.score < GRIP.minScore) continue;
      if (area(det.box) > handArea * GRIP.maxAreaRatio) continue;
      const tips = FINGERTIPS.filter((i) => distToBox(hand.landmarks[i]!, det.box) <= reach);
      if (tips.length < GRIP.minTips) continue;
      // A grip uses the thumb or index finger. Curled ring and little fingers
      // also brush whatever is behind the hand, such as a pattern on a shirt.
      if (!tips.includes(THUMB_TIP) && !tips.includes(INDEX_TIP)) continue;
      if (!best || det.score > best.score) best = { box: det.box, source: "detector", score: det.score };
    }
  }
  if (best) return best;

  // Fallback: the biggest (nearest) hand that is gripping something.
  let fallback: Hand | null = null;
  let fallbackArea = 0;
  for (const hand of hands) {
    if (hand.landmarks.length < 21 || isOpenHand(hand)) continue;
    const a = area(boundsOf(hand.landmarks));
    if (a > fallbackArea) {
      fallback = hand;
      fallbackArea = a;
    }
  }
  if (!fallback) return null;
  return { box: expand(boundsOf(fallback.landmarks), GRIP.handPad), source: "hand", score: 0 };
}

/**
 * Follows the held object from frame to frame. While a student turns an
 * object, it often hides their fingers and the hand model loses the hand for a
 * frame or two. Once a hand has gripped a box, keep following that box for a
 * short time, so capture doesn't stutter.
 */
export class HeldTracker {
  private last: Held | null = null;
  private lastGripAt = 0;

  update(hands: Hand[], detections: Detection[], now: number): Held | null {
    const held = pickHeld(hands, detections);
    if (held) {
      this.last = held;
      this.lastGripAt = now;
      return held;
    }
    const last = this.last;
    if (!last || last.source !== "detector" || now - this.lastGripAt > GRIP.holdMs) {
      this.last = null;
      return null;
    }
    let follow: Detection | null = null;
    let overlap = GRIP.followIou;
    for (const det of detections) {
      if (WORN_LABELS.has(det.label) || det.score < GRIP.minScore) continue;
      const o = iou(det.box, last.box);
      if (o >= overlap) {
        follow = det;
        overlap = o;
      }
    }
    if (!follow) return null;
    this.last = { box: follow.box, source: "detector", score: follow.score };
    return this.last;
  }

  reset(): void {
    this.last = null;
  }
}
