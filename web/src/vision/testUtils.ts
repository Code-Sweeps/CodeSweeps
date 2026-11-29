import { iou } from "./geometry";
import { APPLE_STEM } from "./handheld.fixtures";
import type { Frame, VisionModels } from "./models";
import type { Box, Detection, Hand } from "./types";

// Test helpers: fake models and fake frames, so vision tests need no model
// files, no GPU and no camera.

// A fake frame says what the models would find in it: hands, boxes, and the
// feature vector for each region of the picture.
export type Region = { box: Box; vector: number[] };
export type FakeFrame = { hands: Hand[]; detections: Detection[]; regions: Region[] };

export const BACKGROUND = [0, 0, 0, 1];
export const APPLE = [1, 0, 0, 0];
export const APPLE_TURNED = [0.9, 0.3, 0, 0];
export const BOTTLE = [0, 1, 0, 0];
export const SHIRT = [0, 0, 1, 0];
export const CHAIR = [0.6, 0, 0.6, 0];

export function fakeModels() {
  const calls = { hands: 0, objects: 0, embeds: [] as Array<{ crop: Box; shrink: number }> };
  const models: VisionModels = {
    hands: (f) => {
      calls.hands++;
      return (f as unknown as FakeFrame).hands;
    },
    objects: (f) => {
      calls.objects++;
      return (f as unknown as FakeFrame).detections;
    },
    embed: (f, crop, shrink = 1) => {
      calls.embeds.push({ crop, shrink });
      let best: Region | null = null;
      let overlap = 0.3;
      for (const r of (f as unknown as FakeFrame).regions) {
        const o = iou(r.box, crop);
        if (o > overlap) {
          best = r;
          overlap = o;
        }
      }
      return Float32Array.from(best ? best.vector : BACKGROUND);
    },
  };
  return { models, calls };
}

export const frame = (f: Partial<FakeFrame>) => ({ hands: [], detections: [], regions: [], ...f }) as unknown as Frame;

export const appleBox = APPLE_STEM.detections.find((d) => d.label === "apple")!.box;
export const personBox = APPLE_STEM.detections.find((d) => d.label === "person")!.box;

/** A student holding an apple up, in front of their shirt. */
export const holdingApple = (vector = APPLE) =>
  frame({
    hands: APPLE_STEM.hands,
    detections: APPLE_STEM.detections,
    regions: [
      { box: appleBox, vector },
      { box: personBox, vector: SHIRT },
    ],
  });

/** What the robot sees later: things on the floor, nobody holding them. */
export const onTheFloor = (...things: Array<{ label?: string; box: Box; vector: number[] }>) =>
  frame({
    detections: things.map((t) => ({ label: t.label ?? "thing", score: 0.6, box: t.box })),
    regions: things.map((t) => ({ box: t.box, vector: t.vector })),
  });

export const LEFT: Box = { x: 0.1, y: 0.5, w: 0.25, h: 0.3 };
export const RIGHT: Box = { x: 0.6, y: 0.5, w: 0.25, h: 0.3 };
