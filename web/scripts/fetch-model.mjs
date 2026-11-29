/**
 * Download MobileNet v2 alpha 0.5 (224) — lite / faster for classroom use.
 * Run once: npm run fetch-model
 *
 * Graph matches @tensorflow-models/mobilenet (embedding + 1000-class logits).
 * The app then soft-maxes only over classroom ImageNet ids.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "models", "mobilenet_v2_0.5_224");

const BASE =
  "https://tfhub.dev/google/imagenet/mobilenet_v2_050_224/classification/2";

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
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
    const url = `${BASE}/${rel}?tfjs-format=file`;
    console.log("Fetching", rel);
    const buf = await fetchBytes(url);
    await writeFile(path.join(OUT, rel), buf);
  }
  console.log(`Wrote ${paths.size + 1} files to ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
