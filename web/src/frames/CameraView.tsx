import { useEffect, useRef, useState } from "react";
import { latestFrame, onFrame, startFramesClient } from "./client";
import type { YoloBox } from "../vision/yolo";

const STALE_MS = 2000;

type Props = {
  boxes?: YoloBox[];
};

/** Live phone camera preview with YOLOv8 boxes for handheld classroom objects. */
export default function CameraView({ boxes = [] }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;
  const [stale, setStale] = useState(true);
  const lastRef = useRef(0);

  useEffect(() => {
    startFramesClient();
    const unsub = onFrame((bitmap) => {
      lastRef.current = Date.now();
      setStale((s) => (s ? false : s));
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
      if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0);
      drawBoxes(ctx, boxesRef.current);
    });

    const tick = setInterval(() => {
      const age = Date.now() - lastRef.current;
      const has = latestFrame() !== null && age < STALE_MS;
      setStale((s) => (s === !has ? s : !has));
      const canvas = canvasRef.current;
      const frame = latestFrame();
      if (!canvas || !frame || !has) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(frame, 0, 0);
      drawBoxes(ctx, boxesRef.current);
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

function drawBoxes(ctx: CanvasRenderingContext2D, boxes: YoloBox[]) {
  for (const b of boxes) {
    if (!b.target && b.classId !== 0) continue;
    const isTarget = Boolean(b.target);
    ctx.strokeStyle = isTarget ? "#22c55e" : "#38bdf8";
    ctx.lineWidth = 3;
    ctx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
    const tag = isTarget
      ? `${b.target!.emoji} ${b.target!.label} ${Math.round(b.score * 100)}%`
      : `person ${Math.round(b.score * 100)}%`;
    ctx.font = "bold 14px sans-serif";
    const tw = ctx.measureText(tag).width + 8;
    ctx.fillStyle = isTarget ? "#166534" : "#0369a1";
    ctx.fillRect(b.x1, Math.max(0, b.y1 - 20), tw, 20);
    ctx.fillStyle = "#fff";
    ctx.fillText(tag, b.x1 + 4, Math.max(14, b.y1 - 5));
  }
}
