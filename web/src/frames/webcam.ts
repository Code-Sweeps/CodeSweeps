// The laptop or smartboard's own camera, for teaching. Students teach at the
// screen, so they hold the object up to this camera; the robot then looks for
// it through the phone (client.ts).
//
// Frames never leave the tab: there is no relay and no network here. Each
// frame is replaced by the next and closed; none is stored.

/** Same size and JPEG quality as the phone's frames (capture/capture.ts), so an object looks alike to the models on both cameras. */
const OUT = 224;
const JPEG_QUALITY = 0.4;
/** About 10 frames a second: plenty for teaching, and light on an old laptop. */
const FRAME_MS = 100;

export type WebcamState = "off" | "starting" | "on" | "blocked";

/** An opened camera: `grab` returns the current picture (or null if none is ready), `stop` turns the camera off. */
export type OpenedCamera = { grab: () => Promise<ImageBitmap | null>; stop: () => void };
export type OpenCamera = () => Promise<OpenedCamera>;

type Deps = {
  open: OpenCamera;
  /** Start calling `tick` regularly; returns a function that stops it. */
  timer?: (tick: () => void) => () => void;
};

/** The middle square of a camera picture. */
export function squareCrop(width: number, height: number): { sx: number; sy: number; side: number } {
  const side = Math.min(width, height);
  return { sx: (width - side) / 2, sy: (height - side) / 2, side };
}

/**
 * A camera shared by whoever needs it. It turns on with the first `use()` and
 * off when the last user leaves, so the camera light is only on while the
 * Teach page shows it.
 */
export function createWebcam(deps: Deps) {
  const timer =
    deps.timer ??
    ((tick) => {
      const t = setInterval(tick, FRAME_MS);
      return () => clearInterval(t);
    });

  let users = 0;
  let state: WebcamState = "off";
  let camera: OpenedCamera | null = null;
  let stopTimer: (() => void) | null = null;
  let latest: ImageBitmap | null = null;
  let grabbing = false;
  /** Counts each start, so a camera that finishes opening late knows it is no longer wanted. */
  let session = 0;
  const frameListeners = new Set<(bitmap: ImageBitmap) => void>();
  const stateListeners = new Set<() => void>();

  const setState = (next: WebcamState) => {
    if (next === state) return;
    state = next;
    for (const cb of stateListeners) cb();
  };

  const tick = async () => {
    const cam = camera;
    if (!cam || grabbing) return;
    grabbing = true;
    try {
      const bitmap = await cam.grab();
      if (!bitmap) return;
      if (camera !== cam) {
        bitmap.close(); // released while this picture was being made
        return;
      }
      latest?.close();
      latest = bitmap;
      for (const cb of frameListeners) cb(bitmap);
    } catch {
      // A dropped frame; the next tick tries again.
    } finally {
      grabbing = false;
    }
  };

  const start = async () => {
    const mine = ++session;
    setState("starting");
    try {
      const opened = await deps.open();
      if (mine !== session || users === 0) {
        opened.stop();
        return;
      }
      camera = opened;
      stopTimer = timer(() => void tick());
      setState("on");
    } catch {
      if (mine === session) setState("blocked");
    }
  };

  const stop = () => {
    session++;
    stopTimer?.();
    stopTimer = null;
    camera?.stop();
    camera = null;
    latest?.close();
    latest = null;
    setState("off");
  };

  return {
    /** Turn the camera on (if it isn't) and keep it on until the returned function is called. */
    use(): () => void {
      users++;
      if (users === 1) void start();
      let left = false;
      return () => {
        if (left) return;
        left = true;
        users--;
        if (users === 0) stop();
      };
    },
    /** The newest frame, owned by the webcam: copy it before keeping it. */
    latest: (): ImageBitmap | null => latest,
    onFrame(cb: (bitmap: ImageBitmap) => void): () => void {
      frameListeners.add(cb);
      return () => frameListeners.delete(cb);
    },
    state: (): WebcamState => state,
    onState(cb: () => void): () => void {
      stateListeners.add(cb);
      return () => stateListeners.delete(cb);
    },
  };
}

/** Open the browser's camera and return 224 x 224 frames from it. */
const openBrowserCamera: OpenCamera = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (e) {
    for (const track of stream.getTracks()) track.stop();
    throw e;
  }
  const canvas = document.createElement("canvas");
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext("2d", { alpha: false });

  return {
    async grab() {
      if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) return null;
      const { sx, sy, side } = squareCrop(video.videoWidth, video.videoHeight);
      ctx.drawImage(video, sx, sy, side, side, 0, 0, OUT, OUT);
      // Through JPEG, like a phone frame, so both cameras give the models the same kind of picture.
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
      return blob ? createImageBitmap(blob) : null;
    },
    stop() {
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    },
  };
};

/** The tab's one webcam. */
export const webcam = createWebcam({ open: openBrowserCamera });
