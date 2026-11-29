import * as tf from "@tensorflow/tfjs";
import * as mobilenet from "@tensorflow-models/mobilenet";
import {
  bestClassroomHit,
  CLASSROOM_IMAGENET_IDS,
  type TargetHit,
} from "./icons";

/** Frames from WS1 are ImageBitmaps; ImageData is allowed for tests. */
export type FrameInput = ImageBitmap | ImageData | HTMLCanvasElement;

export type ClassHit = { className: string; probability: number };

/** Feature vectors for teach (WS2-2) plus classroom-only classification. */
export interface Embedder {
  embed(frame: FrameInput): tf.Tensor1D;
  /** Softmax only over classroom ImageNet ids — never returns other classes. */
  classifyClassroom(frame: FrameInput): Promise<TargetHit | null>;
  readonly size: number;
}

/** Lite MobileNet v2 (alpha 0.5) — smaller / faster for the smartboard tab. */
const DEFAULT_MODEL_URL = "/models/mobilenet_v2_0.5_224/model.json";
const INPUT_RANGE: [number, number] = [0, 1];

const CLASS_INDEX_TENSOR = () =>
  tf.tensor1d(CLASSROOM_IMAGENET_IDS, "int32");

export type CreateEmbedderOptions = {
  modelUrl?: string | tf.io.IOHandler;
};

/**
 * Load a lite MobileNet v2 from laptop files and warm it up.
 * Classification is restricted to CLASSROOM_IMAGENET_IDS.
 */
export async function createEmbedder(
  options: CreateEmbedderOptions = {},
): Promise<Embedder> {
  try {
    await tf.setBackend("webgl");
  } catch {
    await tf.setBackend("cpu");
  }
  await tf.ready();

  const model = await mobilenet.load({
    version: 2,
    alpha: 0.5,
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

  const classIndex = CLASS_INDEX_TENSOR();

  return {
    size,
    embed(frame: FrameInput): tf.Tensor1D {
      const pixels = tf.browser.fromPixels(frame);
      try {
        const raw = model.infer(pixels, true) as tf.Tensor;
        const embedding = tf.squeeze(raw) as tf.Tensor1D;
        if (raw !== embedding) raw.dispose();
        return embedding;
      } finally {
        pixels.dispose();
      }
    },
    async classifyClassroom(frame: FrameInput): Promise<TargetHit | null> {
      const pixels = tf.browser.fromPixels(frame);
      // Logits over ImageNet-1000, then keep only classroom ids and re-softmax.
      const probs = tf.tidy(() => {
        const logits = tf.squeeze(model.infer(pixels, false) as tf.Tensor) as tf.Tensor1D;
        const classroomLogits = tf.gather(logits, classIndex);
        return tf.softmax(classroomLogits) as tf.Tensor1D;
      });
      pixels.dispose();
      const data = await probs.data();
      probs.dispose();

      const scored = CLASSROOM_IMAGENET_IDS.map((imagenetId, i) => ({
        imagenetId,
        probability: data[i] ?? 0,
      }));
      return bestClassroomHit(scored);
    },
  };
}
