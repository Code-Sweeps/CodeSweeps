import { VisionEngine } from "./engine";
import type { Frame, VisionModels } from "./models";
import type { FrameResult, LabelInfo } from "./types";

// Messages between the page and the vision worker. The models run in a worker
// so that a slow laptop stays smooth while students drag blocks.
//
// Frames go in; only boxes, names and numbers come back. The saved examples
// never leave the worker's memory.

export type Request =
  | { id: number; type: "load" }
  | {
      id: number;
      type: "frame";
      frame: Frame;
      teach: boolean;
      recognise: boolean;
      capture: string | null;
      now: number;
    }
  | { id: number; type: "nothing"; frames: Frame[] }
  | { id: number; type: "clearLabel"; name: string }
  | { id: number; type: "clearAll" };

export type Response =
  | { id: number; ok: true; result: FrameResult | null; labels: LabelInfo[]; nothing: number }
  | { id: number; ok: false; error: string };

/**
 * The worker's side of the protocol. The models load on the first request.
 * Every frame is closed once the models have read it, whatever happens.
 */
export function createHandler(
  loadModels: () => Promise<VisionModels>,
  closeFrame: (frame: Frame) => void = (frame) => frame.close(),
): (req: Request) => Promise<Response> {
  let loading: Promise<VisionEngine> | null = null;

  return async (req) => {
    const frames = req.type === "frame" ? [req.frame] : req.type === "nothing" ? req.frames : [];
    try {
      loading ??= loadModels().then((models) => new VisionEngine(models));
      let engine: VisionEngine;
      try {
        engine = await loading;
      } catch (e) {
        loading = null; // let the next request try again
        throw e;
      }
      let result: FrameResult | null = null;
      if (req.type === "frame") result = engine.analyse(req.frame, req);
      else if (req.type === "nothing") engine.captureNothing(req.frames);
      else if (req.type === "clearLabel") engine.clearLabel(req.name);
      else if (req.type === "clearAll") engine.clearAll();
      return { id: req.id, ok: true, result, labels: engine.labels(), nothing: engine.nothingCount };
    } catch (e) {
      return { id: req.id, ok: false, error: e instanceof Error ? e.message : String(e) };
    } finally {
      for (const frame of frames) closeFrame(frame);
    }
  };
}
