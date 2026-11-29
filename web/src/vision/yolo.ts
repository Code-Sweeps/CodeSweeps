import * as ort from "onnxruntime-web";
import { CLASSROOM_TARGETS, type ClassroomTarget } from "./icons";

const INPUT = 640;
const CONF = 0.35;
const IOU = 0.45;

/** COCO-80 class id → classroom target id (only handheld-friendly objects). */
const COCO_TO_TARGET: Record<number, string> = {
  24: "backpack", // backpack
  39: "water_bottle", // bottle
  41: "cup", // cup
  63: "laptop", // laptop
  64: "mouse", // mouse
  66: "keyboard", // keyboard
  73: "book", // book
};

const COCO_NAMES: Record<number, string> = {
  0: "person",
  24: "backpack",
  39: "bottle",
  41: "cup",
  63: "laptop",
  64: "mouse",
  66: "keyboard",
  73: "book",
};

export type YoloBox = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score: number;
  classId: number;
  label: string;
  target: ClassroomTarget | null;
};

export type YoloDetector = {
  detect(bitmap: ImageBitmap): Promise<YoloBox[]>;
};

function iou(a: YoloBox, b: YoloBox): number {
  const x1 = Math.max(a.x1, b.x1);
  const y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2);
  const y2 = Math.min(a.y2, b.y2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const ua = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter;
  return ua <= 0 ? 0 : inter / ua;
}

function nms(boxes: YoloBox[]): YoloBox[] {
  const sorted = [...boxes].sort((a, b) => b.score - a.score);
  const keep: YoloBox[] = [];
  for (const box of sorted) {
    if (keep.every((k) => k.classId !== box.classId || iou(k, box) < IOU)) {
      keep.push(box);
    }
  }
  return keep;
}

/**
 * Keep detections that look handheld: mid-frame, not huge, and overlapping a
 * person when a person is in view (object in their hands / near their body).
 */
export function filterHandheld(boxes: YoloBox[], frameW: number, frameH: number): YoloBox[] {
  const areaFrame = frameW * frameH;
  const people = boxes.filter((b) => b.classId === 0);
  const objects = boxes.filter((b) => b.target);

  const sized = objects.filter((b) => {
    const w = b.x2 - b.x1;
    const h = b.y2 - b.y1;
    const area = w * h;
    const cx = (b.x1 + b.x2) / 2;
    const cy = (b.y1 + b.y2) / 2;
    // Handheld: not tiny noise, not filling the whole view, roughly centred.
    if (area < areaFrame * 0.01 || area > areaFrame * 0.45) return false;
    if (cx < frameW * 0.12 || cx > frameW * 0.88) return false;
    if (cy < frameH * 0.08 || cy > frameH * 0.92) return false;
    return true;
  });

  if (people.length === 0) return sized;

  // Prefer objects whose centre sits inside an expanded person box.
  const nearPerson = sized.filter((obj) => {
    const cx = (obj.x1 + obj.x2) / 2;
    const cy = (obj.y1 + obj.y2) / 2;
    return people.some((p) => {
      const padX = (p.x2 - p.x1) * 0.15;
      const padY = (p.y2 - p.y1) * 0.15;
      return (
        cx >= p.x1 - padX &&
        cx <= p.x2 + padX &&
        cy >= p.y1 - padY &&
        cy <= p.y2 + padY
      );
    });
  });
  return nearPerson.length > 0 ? nearPerson : sized;
}

function targetForCoco(classId: number): ClassroomTarget | null {
  const id = COCO_TO_TARGET[classId];
  if (!id) return null;
  return CLASSROOM_TARGETS.find((t) => t.id === id) ?? null;
}

export async function createYoloDetector(
  modelUrl = "/models/yolov8n/yolov8n.onnx",
): Promise<YoloDetector> {
  // Wasm files are copied next to the app (see scripts/fetch-model.mjs).
  ort.env.wasm.wasmPaths = "/ort/";

  const session = await ort.InferenceSession.create(modelUrl, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });

  const canvas = document.createElement("canvas");
  canvas.width = INPUT;
  canvas.height = INPUT;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2d context for yolo");

  return {
    async detect(bitmap: ImageBitmap): Promise<YoloBox[]> {
      const srcW = bitmap.width;
      const srcH = bitmap.height;
      ctx.clearRect(0, 0, INPUT, INPUT);
      // Letterbox into 640²
      const scale = Math.min(INPUT / srcW, INPUT / srcH);
      const nw = srcW * scale;
      const nh = srcH * scale;
      const padX = (INPUT - nw) / 2;
      const padY = (INPUT - nh) / 2;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, INPUT, INPUT);
      ctx.drawImage(bitmap, padX, padY, nw, nh);
      const { data } = ctx.getImageData(0, 0, INPUT, INPUT);

      const float = new Float32Array(3 * INPUT * INPUT);
      const plane = INPUT * INPUT;
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        float[p] = data[i]! / 255;
        float[p + plane] = data[i + 1]! / 255;
        float[p + 2 * plane] = data[i + 2]! / 255;
      }

      const tensor = new ort.Tensor("float32", float, [1, 3, INPUT, INPUT]);
      const out = await session.run({ images: tensor });
      const output = out[Object.keys(out)[0]!] as ort.Tensor;
      const dims = output.dims;
      // [1, 84, 8400]
      const attrs = Number(dims[1]);
      const anchors = Number(dims[2]);
      const raw = output.data as Float32Array;

      const candidates: YoloBox[] = [];
      for (let i = 0; i < anchors; i++) {
        let bestCls = 0;
        let bestScore = 0;
        for (let c = 0; c < attrs - 4; c++) {
          const s = raw[(4 + c) * anchors + i]!;
          if (s > bestScore) {
            bestScore = s;
            bestCls = c;
          }
        }
        if (bestScore < CONF) continue;
        // Keep person (for handheld association) and classroom objects.
        if (bestCls !== 0 && !COCO_TO_TARGET[bestCls]) continue;

        const cx = raw[0 * anchors + i]!;
        const cy = raw[1 * anchors + i]!;
        const w = raw[2 * anchors + i]!;
        const h = raw[3 * anchors + i]!;
        // Undo letterbox → source pixels
        const x1 = (cx - w / 2 - padX) / scale;
        const y1 = (cy - h / 2 - padY) / scale;
        const x2 = (cx + w / 2 - padX) / scale;
        const y2 = (cy + h / 2 - padY) / scale;

        candidates.push({
          x1: Math.max(0, x1),
          y1: Math.max(0, y1),
          x2: Math.min(srcW, x2),
          y2: Math.min(srcH, y2),
          score: bestScore,
          classId: bestCls,
          label: COCO_NAMES[bestCls] ?? `class_${bestCls}`,
          target: targetForCoco(bestCls),
        });
      }

      return nms(candidates);
    },
  };
}

export function bestHandheldTarget(boxes: YoloBox[]): YoloBox | null {
  const objs = boxes.filter((b) => b.target);
  if (objs.length === 0) return null;
  return objs.reduce((a, b) => (b.score > a.score ? b : a));
}
