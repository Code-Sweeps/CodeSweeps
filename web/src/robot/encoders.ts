// Encoder math for the Roomba 600 series (Open Interface spec):
// 508.8 counts per wheel turn, 72 mm wheel, 235 mm between the wheels.

export const MM_PER_COUNT = (Math.PI * 72) / 508.8; // ~0.4446 mm
export const WHEEL_BASE_MM = 235;

/** Signed difference between two raw encoder readings, handling the 16-bit wraparound. */
export function encoderDelta(from: number, to: number): number {
  let d = (to - from) & 0xffff;
  if (d > 0x7fff) d -= 0x10000;
  return d;
}

export function mmToCounts(mm: number): number {
  return Math.round(mm / MM_PER_COUNT);
}

/** Counts each wheel travels for a spin-in-place turn of `degrees`. */
export function turnCounts(degrees: number): number {
  const arcMm = (Math.PI * WHEEL_BASE_MM * Math.abs(degrees)) / 360;
  return mmToCounts(arcMm);
}
