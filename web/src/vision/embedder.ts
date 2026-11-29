import * as tf from "@tensorflow/tfjs";
import * as mobilenet from "@tensorflow-models/mobilenet";

/** Frames from WS1 are ImageBitmaps; ImageData is allowed for tests. */
export type FrameInput = ImageBitmap | ImageData | HTMLCanvasElement;

export type ClassHit = { className: string; probability: number };

/** Feature vectors for teach (WS2-2) plus ImageNet labels for live icon mapping. */
export interface Embedder {
  embed(frame: FrameInput): tf.Tensor1D;
  classify(frame: FrameInput, topK?: number): Promise<ClassHit[]>;
  readonly size: number;
}

const DEFAULT_MODEL_URL = "/models/mobilenet_v2_1.0_224/model.json";
// TF Hub MobileNet v2 expects [0, 1]; modelUrl alone would default to [-1, 1].
const INPUT_RANGE: [number, number] = [0, 1];

export type CreateEmbedderOptions = {
  /** Override for tests (local IOHandler or path). */
  modelUrl?: string | tf.io.IOHandler;
};

/**
 * Load MobileNet v2 from files served by the laptop (not a CDN) and warm it up.
 */
export async function createEmbedder(
  options: CreateEmbedderOptions = {},
): Promise<Embedder> {
  // Prefer WebGL in the smartboard tab; fall back to CPU if needed.
  try {
    await tf.setBackend("webgl");
  } catch {
    await tf.setBackend("cpu");
  }
  await tf.ready();

  const model = await mobilenet.load({
    version: 2,
    alpha: 1.0,
    modelUrl: options.modelUrl ?? DEFAULT_MODEL_URL,
    inputRange: INPUT_RANGE,
  });

  const probe = tf.tidy(() => {
    const blank = tf.zeros([224, 224, 3], "int32") as tf.Tensor3D;
    return tf.squeeze(model.infer(blank, true) as tf.Tensor) as tf.Tensor1D;
  });
  await probe.data();
  const size = probe.shape[0] ?? 0;
  probe.dispose();

  const recentMs: number[] = [];

  return {
    size,
    embed(frame: FrameInput): tf.Tensor1D {
      const t0 = performance.now();
      const pixels = tf.browser.fromPixels(frame);
      let embedding: tf.Tensor1D;
      try {
        const raw = model.infer(pixels, true) as tf.Tensor;
        embedding = tf.squeeze(raw) as tf.Tensor1D;
        if (raw !== embedding) raw.dispose();
      } finally {
        pixels.dispose();
      }
      recentMs.push(performance.now() - t0);
      if (recentMs.length > 50) recentMs.shift();
      if (recentMs.length === 50 || recentMs.length % 10 === 0) {
        const sorted = [...recentMs].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
        console.debug(
          `[embedder] median ms / embed (last ${recentMs.length}): ${median.toFixed(1)}`,
        );
      }
      return embedding;
    },
    async classify(frame: FrameInput, topK = 3): Promise<ClassHit[]> {
      // Always go through a tensor — MobileNet's typings omit ImageBitmap.
      const pixels = tf.browser.fromPixels(frame);
      try {
        return await model.classify(pixels, topK);
      } finally {
        pixels.dispose();
      }
    },
  };
}
