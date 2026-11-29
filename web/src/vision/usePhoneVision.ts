import { useEffect, useState } from "react";
import { onFrame, startFramesClient } from "../frames/client";
import { createEmbedder } from "./embedder";
import { iconForName, UNKNOWN_ICON } from "./icons";

export type PhoneVision = {
  /** Goal / track marker — ⭐ until MobileNet hits a mapped classroom class. */
  goalIcon: string;
  /** Top ImageNet label from the latest classified phone frame. */
  label: string;
  confidence: number;
  ready: boolean;
  error: string | null;
};

const MIN_CONFIDENCE = 0.15;
/** Cap ML so it does not starve the camera paint path. */
const CLASSIFY_EVERY_MS = 500;

/**
 * Classify phone frames with MobileNet and map hits to classroom icons.
 * Keeps the star until a known object is seen with enough confidence.
 */
export function usePhoneVision(): PhoneVision {
  const [goalIcon, setGoalIcon] = useState(UNKNOWN_ICON);
  const [label, setLabel] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    let lastClassify = 0;
    let unsub: (() => void) | undefined;

    void (async () => {
      try {
        const embedder = await createEmbedder();
        if (cancelled) return;
        setReady(true);
        startFramesClient();

        unsub = onFrame((bitmap) => {
          const now = performance.now();
          if (busy || cancelled || now - lastClassify < CLASSIFY_EVERY_MS) return;
          lastClassify = now;
          busy = true;
          // Copy so the shared latest bitmap can be closed/replaced for the live view.
          void createImageBitmap(bitmap)
            .then((copy) =>
              embedder.classify(copy, 1).finally(() => {
                copy.close();
              }),
            )
            .then((hits) => {
              if (cancelled) return;
              const top = hits[0];
              if (!top) return;
              setLabel(top.className);
              setConfidence(top.probability);
              if (top.probability < MIN_CONFIDENCE) {
                setGoalIcon(UNKNOWN_ICON);
                return;
              }
              setGoalIcon(iconForName(top.className));
            })
            .catch((e) => {
              if (!cancelled) setError(String(e));
            })
            .finally(() => {
              busy = false;
            });
        });
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  return { goalIcon, label, confidence, ready, error };
}
