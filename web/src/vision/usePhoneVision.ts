import { useEffect, useState } from "react";
import { latestFrame, startFramesClient } from "../frames/client";
import { UNKNOWN_ICON, type ClassroomTarget } from "./icons";
import {
  bestHandheldTarget,
  createYoloDetector,
  filterHandheld,
  type YoloBox,
} from "./yolo";

export type PhoneVision = {
  goalIcon: string;
  target: ClassroomTarget | null;
  label: string;
  confidence: number;
  /** Boxes to draw on the camera (handheld / person-associated). */
  boxes: YoloBox[];
  ready: boolean;
  error: string | null;
};

const DETECT_EVERY_MS = 280;
const HOLD_MS = 2500;

/**
 * YOLOv8n detects classroom objects in the handheld field of view, draws boxes,
 * and locks the best match as the track goal.
 */
export function usePhoneVision(): PhoneVision {
  const [goalIcon, setGoalIcon] = useState(UNKNOWN_ICON);
  const [target, setTarget] = useState<ClassroomTarget | null>(null);
  const [label, setLabel] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [boxes, setBoxes] = useState<YoloBox[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    let holdUntil = 0;
    let timer: ReturnType<typeof setInterval> | undefined;

    void (async () => {
      try {
        const yolo = await createYoloDetector();
        if (cancelled) return;
        setReady(true);
        startFramesClient();

        timer = setInterval(() => {
          if (busy || cancelled) return;
          const frame = latestFrame();
          if (!frame) return;
          busy = true;
          void createImageBitmap(frame)
            .then(async (copy) => {
              try {
                const all = await yolo.detect(copy);
                return filterHandheld(all, copy.width, copy.height);
              } finally {
                copy.close();
              }
            })
            .then((handheld) => {
              if (cancelled) return;
              setBoxes(handheld.filter((b) => b.target || b.classId === 0));
              const best = bestHandheldTarget(handheld);
              const now = performance.now();
              if (best?.target) {
                holdUntil = now + HOLD_MS;
                setTarget(best.target);
                setGoalIcon(best.target.emoji);
                setLabel(best.target.label);
                setConfidence(best.score);
                return;
              }
              if (now < holdUntil) return;
              setTarget(null);
              setGoalIcon(UNKNOWN_ICON);
              setLabel("");
              setConfidence(0);
            })
            .catch((e) => {
              if (!cancelled) setError(String(e));
            })
            .finally(() => {
              busy = false;
            });
        }, DETECT_EVERY_MS);
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, []);

  return { goalIcon, target, label, confidence, boxes, ready, error };
}
