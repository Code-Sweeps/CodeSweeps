/** Resolve a live DOM node tagged with data-help="<id>". */
export function findHelpElement(id: string): HTMLElement | null {
  if (!id) return null;
  const el = document.querySelector(`[data-help="${CSS.escape(id)}"]`);
  return el instanceof HTMLElement ? el : null;
}

export type Spot = { top: number; left: number; width: number; height: number };

export function spotFromElement(el: HTMLElement, pad = 6): Spot {
  const r = el.getBoundingClientRect();
  return {
    top: r.top - pad,
    left: r.left - pad,
    width: r.width + pad * 2,
    height: r.height + pad * 2,
  };
}

const CLASS = "help-highlight";

/**
 * Mark one element as the help spotlight target. Returns cleanup.
 * Keeps a fixed-position hole overlay in sync with the element's box
 * (so overflow:hidden parents don't clip the ring).
 */
export function attachHelpHighlight(
  el: HTMLElement,
  onSpot: (spot: Spot | null) => void,
): () => void {
  el.classList.add(CLASS);
  el.scrollIntoView({ block: "nearest", inline: "nearest" });

  const paint = () => onSpot(spotFromElement(el));
  paint();

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(paint) : null;
  ro?.observe(el);
  window.addEventListener("resize", paint);
  window.addEventListener("scroll", paint, true);

  return () => {
    el.classList.remove(CLASS);
    ro?.disconnect();
    window.removeEventListener("resize", paint);
    window.removeEventListener("scroll", paint, true);
    onSpot(null);
  };
}
