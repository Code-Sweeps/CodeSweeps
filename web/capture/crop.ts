/** Centre-square crop of a video frame, for MobileNet-sized JPEGs. */

export function centreCropRect(w: number, h: number): { sx: number; sy: number; s: number } {
  const s = Math.min(w, h);
  return { sx: (w - s) / 2, sy: (h - s) / 2, s };
}

/** Skip sending when the socket is backed up past 64 KB. */
export function shouldSkipFrame(bufferedAmount: number): boolean {
  return bufferedAmount > 64 * 1024;
}
