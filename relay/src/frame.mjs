/** Shape check matching shared/schemas/frame.schema.json (WS0-1). */

export function isValidFrame(msg) {
  if (!msg || typeof msg !== "object") return false;
  if (msg.type !== "frame") return false;
  if (!Number.isInteger(msg.seq) || !Number.isInteger(msg.t)) return false;
  if (msg.w !== 224 || msg.h !== 224) return false;
  if (typeof msg.jpeg !== "string" || msg.jpeg.length === 0) return false;
  return true;
}

/** Drop for slow tab clients instead of queueing (256 KB). */
export function shouldDropForTab(bufferedAmount) {
  return bufferedAmount >= 256 * 1024;
}
