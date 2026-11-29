import { centreCropRect, shouldSkipFrame } from "./crop";

const FRAME_MS = 100; // ~10 fps; drop older frames on the laptop if we fall behind
const OUT = 224;
const BACKOFF_MS = [500, 1000, 2000, 4000];

const video = document.getElementById("video") as HTMLVideoElement;
const badge = document.getElementById("badge") as HTMLDivElement;
const errEl = document.getElementById("err") as HTMLDivElement;

const canvas = document.createElement("canvas");
canvas.width = OUT;
canvas.height = OUT;
const ctx = canvas.getContext("2d", { alpha: false })!;

const startedAt = performance.now();
let seq = 0;
let ws: WebSocket | null = null;
let backoffStep = 0;
let loopTimer: ReturnType<typeof setTimeout> | null = null;
let wakeLock: WakeLockSentinel | null = null;

function phoneUrl(): string {
  const { protocol, hostname, search } = location;
  const wsProto = protocol === "https:" ? "wss:" : "ws:";
  // Dev: Vite preview/dev may not proxy /phone; production relay serves this page on :8443.
  const port = location.port === "8443" || location.port === "" ? "" : ":8443";
  const host = port ? `${hostname}${port}` : location.host;
  return `${wsProto}//${host}/phone${search}`;
}

function setConnected(ok: boolean) {
  badge.textContent = ok ? "Connected" : "Disconnected";
  badge.classList.toggle("ok", ok);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      resolve(dataUrl.slice(dataUrl.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function scheduleFrame() {
  if (loopTimer !== null) clearTimeout(loopTimer);
  loopTimer = setTimeout(tick, FRAME_MS);
}

async function tick() {
  try {
    if (
      ws &&
      ws.readyState === WebSocket.OPEN &&
      !shouldSkipFrame(ws.bufferedAmount) &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      const { sx, sy, s } = centreCropRect(video.videoWidth, video.videoHeight);
      ctx.drawImage(video, sx, sy, s, s, 0, 0, OUT, OUT);
      const blob = await new Promise<Blob | null>((resolve) =>
        // Lower quality = smaller WS payloads = less live-view lag on Wi-Fi.
        canvas.toBlob(resolve, "image/jpeg", 0.5),
      );
      if (blob && ws.readyState === WebSocket.OPEN && !shouldSkipFrame(ws.bufferedAmount)) {
        const jpeg = await blobToBase64(blob);
        ws.send(
          JSON.stringify({
            type: "frame",
            seq: seq++,
            t: Math.round(performance.now() - startedAt),
            w: OUT,
            h: OUT,
            jpeg,
          }),
        );
      }
    }
  } catch (e) {
    errEl.textContent = e instanceof Error ? e.message : String(e);
  }
  scheduleFrame();
}

function connect() {
  if (ws) {
    ws.onclose = null;
    ws.close();
  }
  const socket = new WebSocket(phoneUrl());
  ws = socket;
  socket.onopen = () => {
    backoffStep = 0;
    setConnected(true);
  };
  socket.onclose = () => {
    setConnected(false);
    const delay = BACKOFF_MS[Math.min(backoffStep, BACKOFF_MS.length - 1)]!;
    backoffStep += 1;
    setTimeout(connect, delay);
  };
  socket.onerror = () => {
    // onclose handles reconnect
  };
}

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 640 },
      height: { ideal: 480 },
    },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

async function requestWakeLock() {
  try {
    if (!("wakeLock" in navigator)) return;
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => {
      wakeLock = null;
    });
  } catch {
    // Old phones may deny; capture still works.
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void requestWakeLock();
});

async function main() {
  setConnected(false);
  try {
    await startCamera();
    await requestWakeLock();
    connect();
    scheduleFrame();
  } catch (e) {
    errEl.textContent =
      e instanceof Error
        ? e.message
        : "Camera failed. Open this page over HTTPS and allow the camera.";
  }
}

void main();
