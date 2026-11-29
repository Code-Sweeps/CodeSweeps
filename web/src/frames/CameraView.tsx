import { useEffect, useRef, useState } from "react";
import { latestFrame, onFrame, startFramesClient } from "./client";

const STALE_MS = 2000;
/** Draw at this many canvas pixels per frame pixel, so boxes and labels stay sharp on a smartboard. */
const SHARPNESS = 3;

/** A box to draw over the camera, in frame coordinates (0 to 1). */
export type OverlayBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  /** Orange for Teach, blue for Run: the colours of the architecture diagram. */
  tone: "teach" | "run";
};

export type Overlay = {
  boxes: OverlayBox[];
  /** Small dots, such as hand landmarks. */
  points: Array<{ x: number; y: number }>;
};

const TONES = { teach: "#C2410C", run: "#1D4ED8" };

type Props = {
  overlay?: Overlay;
};

/** Live phone camera preview, with whatever the vision module wants drawn on top. */
export default function CameraView({ overlay }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The paint loop below reads the newest overlay without restarting.
  const overlayRef = useRef(overlay);
  useEffect(() => {
    overlayRef.current = overlay;
  }, [overlay]);
  const [stale, setStale] = useState(true);
  const lastRef = useRef(0);

  useEffect(() => {
    startFramesClient();

    const paint = (bitmap: ImageBitmap) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = bitmap.width * SHARPNESS;
      const h = bitmap.height * SHARPNESS;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0, w, h);
      if (overlayRef.current) drawOverlay(ctx, overlayRef.current, w, h);
    };

    const unsub = onFrame((bitmap) => {
      lastRef.current = Date.now();
      setStale((s) => (s ? false : s));
      paint(bitmap);
    });

    // Repaint between frames too, so boxes keep up when the camera is slow.
    const tick = setInterval(() => {
      const age = Date.now() - lastRef.current;
      const frame = latestFrame();
      const has = frame !== null && age < STALE_MS;
      setStale((s) => (s === !has ? s : !has));
      if (frame && has) paint(frame);
    }, 100);

    return () => {
      unsub();
      clearInterval(tick);
    };
  }, []);

  return (
    <div className="camera">
      <canvas ref={canvasRef} className="track" aria-label="Live phone camera" />
      {stale && <p className="camera-empty">No camera yet</p>}
    </div>
  );
}

function drawOverlay(ctx: CanvasRenderingContext2D, overlay: Overlay, w: number, h: number) {
  const unit = w / 224; // sizes below are tuned for a 224 px frame

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(31, 34, 64, 0.8)";
  ctx.lineWidth = unit * 0.6;
  for (const p of overlay.points) {
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, unit * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  for (const b of overlay.boxes) {
    const colour = TONES[b.tone];
    const x = b.x * w;
    const y = b.y * h;
    // A white line under the coloured one keeps the box visible on any background.
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = unit * 4;
    ctx.strokeRect(x, y, b.w * w, b.h * h);
    ctx.strokeStyle = colour;
    ctx.lineWidth = unit * 2.4;
    ctx.strokeRect(x, y, b.w * w, b.h * h);

    if (!b.label) continue;
    const size = unit * 11;
    ctx.font = `700 ${size}px "Lexend Variable", system-ui, sans-serif`;
    const tagW = Math.min(w, ctx.measureText(b.label).width + unit * 8);
    const tagH = size * 1.5;
    // The tag sits above the box, or inside its top edge when there is no room.
    const tagX = Math.min(Math.max(0, x - unit * 1.2), w - tagW);
    const tagY = y - tagH >= 0 ? y - tagH : y;
    ctx.fillStyle = colour;
    ctx.fillRect(tagX, tagY, tagW, tagH);
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(b.label, tagX + unit * 4, tagY + tagH / 2, tagW - unit * 8);
  }
}
