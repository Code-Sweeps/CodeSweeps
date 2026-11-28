import { useEffect, useRef, useState } from "react";
import { latestFrame, onFrame, startFramesClient } from "./client";

const STALE_MS = 2000;

/** Live phone camera preview for the Teach panel and Code mode right panel. */
export default function CameraView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stale, setStale] = useState(true);
  const lastRef = useRef(0);

  useEffect(() => {
    startFramesClient();
    const unsub = onFrame((bitmap) => {
      lastRef.current = Date.now();
      setStale(false);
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
      setStale(!has);
    }, 250);

    return () => {
      unsub();
      clearInterval(tick);
    };
  }, []);

  return (
    <div className="camera-wrap">
      <h2 className="camera-title">Phone camera</h2>
      <div className="camera-frame">
        <canvas ref={canvasRef} className="camera-canvas" aria-label="Live phone camera" />
        {stale && <p className="camera-empty">No camera yet</p>}
      </div>
    </div>
  );
}
