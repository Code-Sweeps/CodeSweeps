// What the "Robot sees" readout says, kept apart from the component so it can
// be tested without a browser.

/**
 * One vision result, as in OVERVIEW.md (step R3):
 * `{ "variable": "water_bottle", "confidence": 0.93 }`, with `variable` null
 * when nothing matches well enough.
 */
export interface VisionResult {
  variable: string | null;
  /** 0 to 1. */
  confidence: number;
}

/** Anything that sends vision results: the vision module (WS2-3) or a fake feed. */
export interface PredictionSource {
  /** Subscribe to results. Returns an unsubscribe function. */
  onPrediction(cb: (r: VisionResult) => void): () => void;
}

/** "water_bottle (87%)", or "nothing". */
export function seesText(r: VisionResult | null): string {
  if (!r || !r.variable) return "nothing";
  const pct = Math.round(Math.max(0, Math.min(1, Number(r.confidence) || 0)) * 100);
  return `${r.variable} (${pct}%)`;
}
