/**
 * Download the vision models once, so the kit works with no internet:
 * - Hand Landmarker (finds the hand holding the object)
 * - EfficientDet-Lite0 (boxes round things)
 * - MobileNetV3-Large embedder (turns a crop into a feature vector)
 * and copy the MediaPipe WebAssembly runtime next to them.
 *
 * Run once: npm run fetch-model
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "models", "mediapipe");
const BASE = "https://storage.googleapis.com/mediapipe-models";

// Pinned versions and checksums: a changed or damaged download fails loudly
// instead of quietly changing what the robot sees.
const MODELS = [
  {
    file: "hand_landmarker.task",
    url: `${BASE}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
    sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
  },
  {
    file: "efficientdet_lite0.tflite",
    url: `${BASE}/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite`,
    sha256: "4b59100025bea1235a84c1038879a6cccc9f6c49f5e41144e91e74d99e780993",
  },
  {
    file: "mobilenet_v3_large.tflite",
    url: `${BASE}/image_embedder/mobilenet_v3_large/float32/1/mobilenet_v3_large.tflite`,
    sha256: "11af3c560dfeed7737cb4c03c23bf52a8403020784192d4dea0b74862a12828d",
  },
];

// The worker is an ES module, so it needs MediaPipe's module build of the runtime.
const WASM_FILES = ["vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function fetchModel({ file, url, sha256: want }) {
  const dest = path.join(OUT, file);
  try {
    if (sha256(await readFile(dest)) === want) {
      console.log(`Have ${file}`);
      return;
    }
  } catch {
    // not downloaded yet
  }
  console.log(`Fetching ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== want) throw new Error(`${file}: checksum ${got} does not match the pinned ${want}`);
  await writeFile(dest, buf);
}

async function copyWasm() {
  const src = path.join(ROOT, "node_modules", "@mediapipe", "tasks-vision", "wasm");
  const dest = path.join(OUT, "wasm");
  await mkdir(dest, { recursive: true });
  for (const file of WASM_FILES) await copyFile(path.join(src, file), path.join(dest, file));
  console.log(`MediaPipe runtime -> ${dest}`);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  for (const model of MODELS) await fetchModel(model);
  await copyWasm();
  console.log(`Models -> ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
