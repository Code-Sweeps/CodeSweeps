/** Default track goal until a classroom object is recognised. */
export const UNKNOWN_ICON = "⭐";

export type ClassroomTarget = {
  id: string;
  label: string;
  emoji: string;
  /**
   * ImageNet-1k class indices (MobileNet output). Classification only
   * soft-maxes over these — the model never “picks” anything else.
   */
  imagenetIds: number[];
};

/**
 * Common classroom objects we allow as the track target.
 * Indices match `@tensorflow-models/mobilenet` IMAGENET_CLASSES.
 */
export const CLASSROOM_TARGETS: ClassroomTarget[] = [
  {
    id: "water_bottle",
    label: "water bottle",
    emoji: "🧴",
    imagenetIds: [898, 440, 737, 907, 720], // water / beer / pop / wine / pill bottle
  },
  {
    id: "cup",
    label: "cup",
    emoji: "☕",
    imagenetIds: [968, 504], // cup, coffee mug
  },
  {
    id: "book",
    label: "book",
    emoji: "📚",
    imagenetIds: [917, 921], // comic book, book jacket
  },
  {
    id: "backpack",
    label: "backpack",
    emoji: "🎒",
    imagenetIds: [414],
  },
  {
    id: "pencil_case",
    label: "pencil case",
    emoji: "✏️",
    imagenetIds: [709], // pencil box, pencil case
  },
  {
    id: "pen",
    label: "pen",
    emoji: "🖊️",
    imagenetIds: [418, 563], // ballpoint, fountain pen
  },
  {
    id: "eraser",
    label: "eraser",
    emoji: "🧽",
    imagenetIds: [767],
  },
  {
    id: "ruler",
    label: "ruler",
    emoji: "📏",
    imagenetIds: [769],
  },
  {
    id: "pencil_sharpener",
    label: "pencil sharpener",
    emoji: "✏️",
    imagenetIds: [710],
  },
  {
    id: "laptop",
    label: "laptop",
    emoji: "💻",
    imagenetIds: [620, 681], // laptop, notebook computer
  },
  {
    id: "keyboard",
    label: "keyboard",
    emoji: "⌨️",
    imagenetIds: [508],
  },
  {
    id: "mouse",
    label: "computer mouse",
    emoji: "🖱️",
    imagenetIds: [673],
  },
  {
    id: "envelope",
    label: "envelope",
    emoji: "✉️",
    imagenetIds: [549],
  },
  {
    id: "binder",
    label: "binder",
    emoji: "📁",
    imagenetIds: [446],
  },
  {
    id: "orange",
    label: "orange",
    emoji: "🍊",
    imagenetIds: [950],
  },
];

/** Flat list of ImageNet ids the classifier is allowed to output. */
export const CLASSROOM_IMAGENET_IDS: number[] = [
  ...new Set(CLASSROOM_TARGETS.flatMap((t) => t.imagenetIds)),
];

const ID_TO_TARGET = new Map<number, ClassroomTarget>();
for (const t of CLASSROOM_TARGETS) {
  for (const id of t.imagenetIds) ID_TO_TARGET.set(id, t);
}

export type TargetHit = {
  target: ClassroomTarget;
  className: string;
  confidence: number;
  imagenetId: number;
};

/** Map a classroom ImageNet id (+ probability) to a target. */
export function targetFromImagenetId(
  imagenetId: number,
  confidence: number,
): TargetHit | null {
  const target = ID_TO_TARGET.get(imagenetId);
  if (!target) return null;
  return {
    target,
    className: target.label,
    confidence,
    imagenetId,
  };
}

/** Best target among scored classroom class probabilities. */
export function bestClassroomHit(
  scored: Array<{ imagenetId: number; probability: number }>,
  minConfidence = 0.2,
): TargetHit | null {
  let best: TargetHit | null = null;
  for (const s of scored) {
    if (s.probability < minConfidence) continue;
    const hit = targetFromImagenetId(s.imagenetId, s.probability);
    if (!hit) continue;
    if (!best || hit.confidence > best.confidence) best = hit;
  }
  return best;
}

/** Turn a teach name into a key (WS3). */
export function normalizeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

/** Emoji for a known target id / label; unknown → star. */
export function iconForName(name: string): string {
  const key = normalizeName(name);
  const found = CLASSROOM_TARGETS.find(
    (t) => t.id === key || normalizeName(t.label) === key,
  );
  return found?.emoji ?? UNKNOWN_ICON;
}
