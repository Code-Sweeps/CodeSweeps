import { FilesetResolver, HandLandmarker, ImageEmbedder, ObjectDetector } from "@mediapipe/tasks-vision";
import type { VisionModels } from "./models";

// The real models, from MediaPipe Tasks. They run in the vision worker, on
// files served by the laptop (`npm run fetch-model`), so the kit works with no
// internet and no frame ever leaves the browser.
//
// | Model                        | Job                                         |
// | ---------------------------- | ------------------------------------------- |
// | Hand Landmarker              | 21 landmarks per hand                       |
// | EfficientDet-Lite0           | Boxes round things. Its labels are not used |
// | MobileNetV3-Large (embedder) | 1280 numbers describing a crop              |

export const MODEL_FILES = {
  hands: "hand_landmarker.task",
  objects: "efficientdet_lite0.tflite",
  embedder: "mobilenet_v3_large.tflite",
};
const WASM_LOADER = "wasm/vision_wasm_module_internal.js";

/** The detector reports anything it is at least this sure is an object. */
const OBJECT_SCORE = 0.2;
const MAX_OBJECTS = 10;
/** Hands hidden behind an object are hard to see, so accept less certain ones. */
const HAND_CONFIDENCE = 0.3;
/** Never shrink a crop below this many pixels a side. */
const MIN_CROP_PX = 16;

/** Fail early, in plain words, when the model files were never downloaded. */
async function checkFiles(base: string): Promise<void> {
  for (const file of [...Object.values(MODEL_FILES), WASM_LOADER]) {
    let ok = false;
    try {
      const res = await fetch(`${base}/${file}`, { method: "HEAD" });
      // A dev server answers a missing file with the app's HTML page.
      ok = res.ok && !(res.headers.get("content-type") ?? "").includes("text/html");
    } catch {
      ok = false;
    }
    if (!ok) throw new Error(`Vision model file ${file} is missing. Run "npm run fetch-model" in web/.`);
  }
}

/**
 * MediaPipe clears `self.ModuleFactory` after starting each model and loads
 * its script again for the next one. In a module worker a script only runs
 * once, so the second model would find no factory. Load it once and keep it.
 */
async function pinWasmFactory(loaderUrl: string): Promise<void> {
  const scope = self as unknown as { ModuleFactory?: unknown };
  await import(/* @vite-ignore */ loaderUrl);
  const factory = scope.ModuleFactory;
  if (!factory) throw new Error("The vision runtime did not load.");
  Object.defineProperty(scope, "ModuleFactory", { get: () => factory, set: () => {}, configurable: true });
}

/** Load the three models from `base` (a URL with no trailing slash). */
export async function loadMediapipeModels(base: string): Promise<VisionModels> {
  await checkFiles(base);
  const fileset = await FilesetResolver.forVisionTasks(`${base}/wasm`, true);
  await pinWasmFactory(fileset.wasmLoaderPath);

  // The models run on the CPU (WebAssembly) on purpose: they are small, and
  // the results are the same on every laptop. Frames still enter through
  // WebGL, so the browser needs graphics acceleration turned on.
  const options = (file: string) => ({
    baseOptions: { modelAssetPath: `${base}/${file}`, delegate: "CPU" as const },
    runningMode: "IMAGE" as const,
  });
  const hands = await HandLandmarker.createFromOptions(fileset, {
    ...options(MODEL_FILES.hands),
    numHands: 2,
    minHandDetectionConfidence: HAND_CONFIDENCE,
    minHandPresenceConfidence: HAND_CONFIDENCE,
  });
  const objects = await ObjectDetector.createFromOptions(fileset, {
    ...options(MODEL_FILES.objects),
    scoreThreshold: OBJECT_SCORE,
    maxResults: MAX_OBJECTS,
  });
  const embedder = await ImageEmbedder.createFromOptions(fileset, {
    ...options(MODEL_FILES.embedder),
    l2Normalize: true,
  });

  const canvas = new OffscreenCanvas(MIN_CROP_PX, MIN_CROP_PX);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No 2D canvas in the vision worker.");

  return {
    hands(frame) {
      const found = hands.detect(frame);
      return found.landmarks.map((landmarks, i) => ({
        landmarks: landmarks.map((p) => ({ x: p.x, y: p.y })),
        world: found.worldLandmarks[i]?.map((p) => ({ x: p.x, y: p.y, z: p.z })),
      }));
    },

    objects(frame) {
      return objects.detect(frame).detections.flatMap((d) => {
        const box = d.boundingBox;
        const category = d.categories[0];
        if (!box || !category) return [];
        return [
          {
            label: category.categoryName,
            score: category.score,
            box: {
              x: box.originX / frame.width,
              y: box.originY / frame.height,
              w: box.width / frame.width,
              h: box.height / frame.height,
            },
          },
        ];
      });
    },

    embed(frame, crop, shrink = 1) {
      const sw = crop.w * frame.width;
      const sh = crop.h * frame.height;
      const side = Math.max(MIN_CROP_PX, Math.round(Math.max(sw, sh) * shrink));
      canvas.width = side;
      canvas.height = side;
      ctx.drawImage(frame, crop.x * frame.width, crop.y * frame.height, sw, sh, 0, 0, side, side);
      const vector = embedder.embed(canvas).embeddings[0]?.floatEmbedding;
      if (!vector) throw new Error("The image model returned no feature vector.");
      // Copy it out: the model reuses its own buffer.
      return Float32Array.from(vector);
    },
  };
}
