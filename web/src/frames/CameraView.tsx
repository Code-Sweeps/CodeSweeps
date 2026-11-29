import { useEffect, useRef, useState } from "react";
import { latestFrame, onFrame, startFramesClient } from "./client";

const STALE_MS = 2000;

/** Live phone camera preview — same panel role as TrackView (visual, no extra chrome). */
export default function CameraView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stale, setStale] = useState(true);
  const lastRef = useRef(0);

  useEffect(() => {
    startFramesClient();
    const unsub = onFrame((bitmap) => {
      lastRef.current = Date.now();
      // Avoid a React re-render on every frame — only clear the empty state once.
      setStale((s) => (s ? false : s));
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
      if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(bitmap, 0, 0);
    });

    const tick = setInterval(() => {
      const age = Date.now() - lastRef.current;
      const has = latestFrame() !== null && age < STALE_MS;
      setStale((s) => (s === !has ? s : !has));
    }, 250);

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
