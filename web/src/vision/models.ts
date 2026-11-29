import type { Box, Detection, Hand } from "./types";

/** A camera frame from `../frames/`. Read it before it is closed, and never keep it. */
export type Frame = ImageBitmap;

/**
 * The three pretrained models the vision module needs. The real ones are in
 * `mediapipe.ts`; tests pass fakes, so they need no model files and no GPU.
 */
export interface VisionModels {
  /** Hands in the frame. */
  hands(frame: Frame): Hand[];
  /** Boxes round things in the frame. */
  objects(frame: Frame): Detection[];
  /**
   * The feature vector for the square region `crop` of the frame. `shrink`
   * below 1 lowers the crop's resolution first, which is how the object looks
   * from further away.
   */
  embed(frame: Frame, crop: Box, shrink?: number): Float32Array;
}
