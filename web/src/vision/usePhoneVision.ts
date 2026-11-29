import { useEffect, useState } from "react";
import { latestFrame, startFramesClient } from "../frames/client";
import { createEmbedder } from "./embedder";
import {
  matchClassroomTarget,
  UNKNOWN_ICON,
  type ClassroomTarget,
} from "./icons";

export type PhoneVision = {
  /** Track / level goal marker. */
  goalIcon: string;
  /** Locked classroom target, or null while still on the star. */
  target: ClassroomTarget | null;
  label: string;
  confidence: number;
  ready: boolean;
  error: string | null;
};

/** How often to sample the latest phone frame for MobileNet (keeps paint path free). */
const CLASSIFY_EVERY_MS = 400;
/** Keep a recognised target on the track briefly if the phone glances away. */
const HOLD_MS = 2500;

/**
 * Recognise a fixed classroom object set from phone frames and lock it as the
 * track goal. Vision polls `latestFrame` so CameraView stays smooth.
 */
export function usePhoneVision(): PhoneVision {
  const [goalIcon, setGoalIcon] = useState(UNKNOWN_ICON);
  const [target, setTarget] = useState<ClassroomTarget | null>(null);
  const [label, setLabel] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    let holdUntil = 0;
    let timer: ReturnType<typeof setInterval> | undefined;

    void (async () => {
      try {
        const embedder = await createEmbedder();
        if (cancelled) return;
        setReady(true);
        startFramesClient();

        timer = setInterval(() => {
          if (busy || cancelled) return;
          const frame = latestFrame();
          if (!frame) return;
          busy = true;
          void createImageBitmap(frame)
            .then((copy) =>
              embedder.classify(copy, 5).finally(() => {
                copy.close();
              }),
            )
            .then((hits) => {
              if (cancelled) return;
              const matched = matchClassroomTarget(hits);
              const now = performance.now();
              if (matched) {
                holdUntil = now + HOLD_MS;
                setTarget(matched.target);
                setGoalIcon(matched.target.emoji);
                setLabel(matched.target.label);
                setConfidence(matched.confidence);
                return;
              }
              if (now < holdUntil) return;
              setTarget(null);
              setGoalIcon(UNKNOWN_ICON);
              const top = hits[0];
              setLabel(top?.className ?? "");
              setConfidence(top?.probability ?? 0);
            })
            .catch((e) => {
              if (!cancelled) setError(String(e));
            })
            .finally(() => {
              busy = false;
            });
        }, CLASSIFY_EVERY_MS);
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, []);

  return { goalIcon, target, label, confidence, ready, error };
}
