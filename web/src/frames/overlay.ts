// Things drawn over a live camera picture, in frame coordinates (0 to 1).

/** A box to draw over the camera. */
export type OverlayBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  /** Orange for Teach, blue for Run: the colours of the architecture diagram. */
  tone: "teach" | "run";
};

export type Overlay = {
  boxes: OverlayBox[];
  /** Small dots, such as hand landmarks. */
  points: Array<{ x: number; y: number }>;
};

/**
 * Flip an overlay left to right. The screen's own camera is shown like a
 * mirror, which is what people expect of a camera facing them; the boxes have
 * to flip with the picture. The models still get the unflipped frame.
 */
export function mirrorOverlay(overlay: Overlay): Overlay {
  return {
    boxes: overlay.boxes.map((b) => ({ ...b, x: 1 - b.x - b.w })),
    points: overlay.points.map((p) => ({ x: 1 - p.x, y: p.y })),
  };
}
