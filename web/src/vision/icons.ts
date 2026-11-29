/** Default level/target icon when MobileNet / the name is not a known classroom object. */
export const UNKNOWN_ICON = "⭐";

const ICONS: Record<string, string> = {
  water_bottle: "🧴",
  beer_bottle: "🧴",
  wine_bottle: "🧴",
  pop_bottle: "🧴",
  soda_bottle: "🧴",
  pill_bottle: "🧴",
  bottle: "🧴",
  pencil_case: "✏️",
  pencil_box: "✏️",
  book: "📚",
  comic_book: "📚",
  backpack: "🎒",
  cup: "☕",
  coffee_mug: "☕",
  notebook: "📓",
  rubber_eraser: "🧽",
  rule: "📏",
  ruler: "📏",
};

/** Turn a label into a lookup key: "Water Bottle" → "water_bottle". */
export function normalizeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

/**
 * Emoji for an ImageNet / teach name. Unknown names keep the star (default target).
 * ImageNet labels can list synonyms ("pencil box, pencil case") — try each.
 */
export function iconForName(name: string): string {
  const synonyms = name.split(",").map((s) => normalizeName(s));
  for (const key of synonyms) {
    if (key && ICONS[key]) return ICONS[key];
  }
  const full = normalizeName(name);
  if (!full) return UNKNOWN_ICON;
  return ICONS[full] ?? UNKNOWN_ICON;
}
