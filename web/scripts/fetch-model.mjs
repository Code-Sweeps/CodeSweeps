/**
 * Download offline models for vision:
 * - MobileNet v2 alpha 0.5 (optional / legacy classify)
 * - YOLOv8n ONNX (handheld detection + boxes)
 * - onnxruntime-web wasm bits into public/ort/
 *
 * Run once: npm run fetch-model
 */
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function fetchMobilenet() {
  const OUT = path.join(ROOT, "public", "models", "mobilenet_v2_0.5_224");
  const BASE =
    "https://tfhub.dev/google/imagenet/mobilenet_v2_050_224/classification/2";
  await mkdir(OUT, { recursive: true });
  const modelJsonUrl = `${BASE}/model.json?tfjs-format=file`;
  console.log("Fetching", modelJsonUrl);
  const modelBuf = await fetchBytes(modelJsonUrl);
  const model = JSON.parse(modelBuf.toString("utf8"));
  await writeFile(path.join(OUT, "model.json"), JSON.stringify(model));
  const paths = new Set();
  for (const w of model.weightsManifest ?? []) {
    for (const p of w.paths ?? []) paths.add(p);
  }
  for (const rel of paths) {
    console.log("Fetching", rel);
    await writeFile(path.join(OUT, rel), await fetchBytes(`${BASE}/${rel}?tfjs-format=file`));
  }
  console.log(`MobileNet → ${OUT}`);
}

async function fetchYolo() {
  const OUT = path.join(ROOT, "public", "models", "yolov8n");
  await mkdir(OUT, { recursive: true });
  // Small YOLOv8n ONNX used by onnxruntime-web demos (offline after fetch).
  const url =
    "https://cdn.jsdelivr.net/gh/Hyuto/yolov8-onnxruntime-web@master/public/model/yolov8n.onnx";
  console.log("Fetching", url);
  await writeFile(path.join(OUT, "yolov8n.onnx"), await fetchBytes(url));
  console.log(`YOLOv8n → ${OUT}`);
}

async function copyOrtWasm() {
  const src = path.join(ROOT, "node_modules", "onnxruntime-web", "dist");
  const dest = path.join(ROOT, "public", "ort");
  await mkdir(dest, { recursive: true });
  await cp(src, dest, { recursive: true });
  console.log(`onnxruntime wasm → ${dest}`);
}

async function main() {
  await fetchMobilenet();
  await fetchYolo();
  await copyOrtWasm();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
