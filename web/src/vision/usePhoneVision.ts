import { useEffect, useState } from "react";
import { latestFrame, startFramesClient } from "../frames/client";
import { createEmbedder } from "./embedder";
import { UNKNOWN_ICON, type ClassroomTarget } from "./icons";

export type PhoneVision = {
  goalIcon: string;
  target: ClassroomTarget | null;
  label: string;
  confidence: number;
  ready: boolean;
  error: string | null;
};

const CLASSIFY_EVERY_MS = 350;
const HOLD_MS = 2500;

/**
 * Recognise only the classroom object set (masked MobileNet) and lock the
 * match as the track goal.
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
              embedder.classifyClassroom(copy).finally(() => {
                copy.close();
              }),
            )
            .then((matched) => {
              if (cancelled) return;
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
              setLabel("");
              setConfidence(0);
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
