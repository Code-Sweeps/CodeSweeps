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

/** Visible viewport in CSS px (handles browser / pinch zoom via visualViewport). */
export function viewBox(): { top: number; left: number; width: number; height: number } {
  const vv = window.visualViewport;
  if (vv) {
    return { top: vv.offsetTop, left: vv.offsetLeft, width: vv.width, height: vv.height };
  }
  return { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight };
}

export type CardBox = { top: number; left: number; width: number; maxHeight: number };

/**
 * Place the tip card in the visible viewport, next to the spotlight when present.
 * Prefers below the spot, then above, then centered.
 */
export function placeHelpCard(spot: Spot | null, wide = false): CardBox {
  const margin = 16;
  const gap = 12;
  const v = viewBox();
  const width = Math.min(wide ? 480 : 360, Math.max(200, v.width - margin * 2));
  const floor = 120;

  if (!spot) {
    const maxHeight = Math.max(floor, v.height - margin * 2);
    return {
      top: v.top + margin,
      left: v.left + (v.width - width) / 2,
      width,
      maxHeight,
    };
  }

  const below = spot.top + spot.height + gap;
  const spaceBelow = v.top + v.height - margin - below;
  const spaceAbove = spot.top - gap - (v.top + margin);

  let top: number;
  let maxHeight: number;
  if (spaceBelow >= floor || spaceBelow >= spaceAbove) {
    top = Math.max(v.top + margin, below);
    maxHeight = Math.max(floor, Math.min(v.height - margin * 2, spaceBelow));
  } else {
    maxHeight = Math.max(floor, Math.min(v.height - margin * 2, spaceAbove));
    top = spot.top - gap - maxHeight;
  }

  let left = spot.left + spot.width / 2 - width / 2;
  left = Math.min(Math.max(left, v.left + margin), v.left + v.width - margin - width);
  top = Math.min(Math.max(top, v.top + margin), v.top + v.height - margin - floor);

  return { top, left, width, maxHeight };
}

const CLASS = "help-highlight";

function onViewChange(paint: () => void): () => void {
  window.addEventListener("resize", paint);
  window.addEventListener("scroll", paint, true);
  const vv = window.visualViewport;
  vv?.addEventListener("resize", paint);
  vv?.addEventListener("scroll", paint);
  return () => {
    window.removeEventListener("resize", paint);
    window.removeEventListener("scroll", paint, true);
    vv?.removeEventListener("resize", paint);
    vv?.removeEventListener("scroll", paint);
  };
}

/**
 * Mark one element as the help spotlight target. Returns cleanup.
 * Keeps a fixed-position hole overlay in sync with the element's box
 * (so overflow:hidden parents don't clip the ring), including under zoom.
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
  const offView = onViewChange(paint);

  return () => {
    el.classList.remove(CLASS);
    ro?.disconnect();
    offView();
    onSpot(null);
  };
}
