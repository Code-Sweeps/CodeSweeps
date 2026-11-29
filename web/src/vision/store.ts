import { latestFrame, startFramesClient } from "../frames/client";
import { webcam } from "../frames/webcam";
import { VisionClient, type Port } from "./client";
import type { Response } from "./protocol";

// The tab's one vision store (WS2-3): a single client and a single worker,
// shared by the Teach panel, the run view, the blocks and the runtime. It
// lives in memory only. Reload the page and every taught variable is gone.

function connect(): Port {
  startFramesClient();
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const port: Port = {
    onMessage: null,
    post: (req, transfer) => worker.postMessage(req, transfer),
  };
  worker.onmessage = (ev: MessageEvent<Response>) => port.onMessage?.(ev.data);
  worker.onerror = (ev) => vision().workerFailed(ev.message || "The vision worker stopped.");
  return port;
}

let client: VisionClient | null = null;

/** The tab's one vision client. Use the functions below unless you need the rest of it. */
export function vision(): VisionClient {
  client ??= new VisionClient({
    connect,
    // Teach from the screen's own camera; recognise from the phone on the robot.
    latestFrame: (camera) => (camera === "webcam" ? webcam.latest() : latestFrame()),
    copyFrame: (frame) => createImageBitmap(frame),
  });
  return client;
}
