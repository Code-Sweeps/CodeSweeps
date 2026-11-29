/**
 * Handheld field of view: a tighter square aimed at what someone is holding
 * (centred, slightly low) rather than the whole scene.
 */
export function centreCropRect(w: number, h: number): { sx: number; sy: number; s: number } {
  const s = Math.min(w, h) * 0.55;
  const sx = (w - s) / 2;
  // Bias downward so hands / a held object fill the crop.
  const sy = Math.min(h - s, Math.max(0, (h - s) * 0.55));
  return { sx, sy, s };
}

/** Skip sending when the socket is backed up past 64 KB. */
export function shouldSkipFrame(bufferedAmount: number): boolean {
  return bufferedAmount > 64 * 1024;
}
