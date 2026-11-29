/** Default track goal until a classroom object is recognised. */
export const UNKNOWN_ICON = "⭐";

export type ClassroomTarget = {
  id: string;
  /** Kid-facing name on the track / readout. */
  label: string;
  emoji: string;
  /** ImageNet class fragments that count as this target. */
  aliases: string[];
};

/** The only objects that may replace the star as the level target. */
export const CLASSROOM_TARGETS: ClassroomTarget[] = [
  {
    id: "water_bottle",
    label: "water bottle",
    emoji: "🧴",
    aliases: [
      "water_bottle",
      "water bottle",
      "beer_bottle",
      "beer bottle",
      "wine_bottle",
      "wine bottle",
      "pop_bottle",
      "soda_bottle",
      "pop bottle",
      "soda bottle",
      "pill_bottle",
      "pill bottle",
      "bottle",
    ],
  },
  {
    id: "pencil_case",
    label: "pencil case",
    emoji: "✏️",
    aliases: ["pencil_case", "pencil case", "pencil_box", "pencil box"],
  },
  {
    id: "book",
    label: "book",
    emoji: "📚",
    aliases: ["book", "comic_book", "comic book", "notebook"],
  },
  {
    id: "backpack",
    label: "backpack",
    emoji: "🎒",
    aliases: ["backpack"],
  },
  {
    id: "cup",
    label: "cup",
    emoji: "☕",
    aliases: ["cup", "coffee_mug", "coffee mug", "mug"],
  },
];

/** Turn a label into a lookup key: "Water Bottle" → "water_bottle". */
export function normalizeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function aliasKeys(target: ClassroomTarget): Set<string> {
  return new Set(target.aliases.map((a) => normalizeName(a)).filter(Boolean));
}

const ALIAS_TO_TARGET: Map<string, ClassroomTarget> = (() => {
  const m = new Map<string, ClassroomTarget>();
  for (const t of CLASSROOM_TARGETS) {
    for (const key of aliasKeys(t)) m.set(key, t);
  }
  return m;
})();

export type TargetHit = {
  target: ClassroomTarget;
  /** Matched ImageNet class string. */
  className: string;
  confidence: number;
};

/**
 * Pick the best classroom target from MobileNet top-k hits.
 * Ignores anything outside CLASSROOM_TARGETS.
 */
export function matchClassroomTarget(
  hits: Array<{ className: string; probability: number }>,
  minConfidence = 0.12,
): TargetHit | null {
  let best: TargetHit | null = null;
  for (const hit of hits) {
    if (hit.probability < minConfidence) continue;
    for (const part of hit.className.split(",")) {
      const key = normalizeName(part);
      const target = ALIAS_TO_TARGET.get(key);
      if (!target) continue;
      if (!best || hit.probability > best.confidence) {
        best = { target, className: hit.className, confidence: hit.probability };
      }
    }
  }
  return best;
}

/** Emoji for a name / ImageNet label; unknown → star. */
export function iconForName(name: string): string {
  for (const part of name.split(",")) {
    const t = ALIAS_TO_TARGET.get(normalizeName(part));
    if (t) return t.emoji;
  }
  return UNKNOWN_ICON;
}
