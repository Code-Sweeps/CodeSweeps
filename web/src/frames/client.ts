export type FrameHandler = (bitmap: ImageBitmap) => void;

type FrameEnvelope = {
  type: "frame";
  seq: number;
  t: number;
  w: number;
  h: number;
  jpeg: string;
};

let latest: ImageBitmap | null = null;
const handlers = new Set<FrameHandler>();
let started = false;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function latestFrame(): ImageBitmap | null {
  return latest;
}

export function onFrame(cb: FrameHandler): () => void {
  handlers.add(cb);
  return () => handlers.delete(cb);
}

async function handleEnvelope(raw: string) {
  let msg: FrameEnvelope;
  try {
    msg = JSON.parse(raw) as FrameEnvelope;
  } catch {
    return;
  }
  if (msg.type !== "frame" || typeof msg.jpeg !== "string") return;

  const bytes = b64ToBytes(msg.jpeg);
  const copy = new Uint8Array(bytes);
  const bitmap = await createImageBitmap(new Blob([copy], { type: "image/jpeg" }));
  latest?.close();
  latest = bitmap;
  for (const cb of handlers) cb(bitmap);
}

/** Connect to the local relay. Safe to call more than once. */
export function startFramesClient(url = "ws://127.0.0.1:8080/frames") {
  if (started) return;
  started = true;

  const connect = () => {
    const ws = new WebSocket(url);
    // Keep only the newest envelope when the tab falls behind (cuts live-view lag).
    let pending: string | null = null;
    let raf = 0;
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      pending = ev.data;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const raw = pending;
        pending = null;
        if (raw) void handleEnvelope(raw);
      });
    };
    ws.onclose = () => {
      setTimeout(connect, 1000);
    };
  };
  connect();
}

/** Test helper: decode one envelope the same way the live client does. */
export async function decodeFrameEnvelope(raw: string): Promise<ImageBitmap> {
  await handleEnvelope(raw);
  if (!latest) throw new Error("decode failed");
  return latest;
}
