import arrowDown from "@phosphor-icons/core/assets/duotone/arrow-circle-down-duotone.svg?raw";
import arrowLeft from "@phosphor-icons/core/assets/duotone/arrow-circle-left-duotone.svg?raw";
import arrowRight from "@phosphor-icons/core/assets/duotone/arrow-circle-right-duotone.svg?raw";
import arrowUp from "@phosphor-icons/core/assets/duotone/arrow-circle-up-duotone.svg?raw";
import arrowUpLeft from "@phosphor-icons/core/assets/duotone/arrow-circle-up-left-duotone.svg?raw";
import arrowUpRight from "@phosphor-icons/core/assets/duotone/arrow-circle-up-right-duotone.svg?raw";
import arrowUTurn from "@phosphor-icons/core/assets/duotone/arrow-u-up-left-duotone.svg?raw";
import camera from "@phosphor-icons/core/assets/duotone/camera-duotone.svg?raw";
import musicNotes from "@phosphor-icons/core/assets/duotone/music-notes-duotone.svg?raw";
import play from "@phosphor-icons/core/assets/duotone/play-duotone.svg?raw";
import repeat from "@phosphor-icons/core/assets/duotone/repeat-duotone.svg?raw";
import timer from "@phosphor-icons/core/assets/duotone/timer-duotone.svg?raw";

// The icons on the blocks: Phosphor duotone icons (phosphor-icons.com, MIT
// licence), the same family as the rest of the app. On a block they're drawn
// white, with the second layer a softer white, so they keep their depth on
// any block colour. Blockly shows them as images, so each SVG file becomes a
// small data URL.

export const ICON_SIZE = 24;

function dataUrl(svg: string): string {
  // White outline (thickened a little, like the app's icons) over a softer white fill.
  const white = svg
    .replace(/fill="currentColor"/g, 'fill="#ffffff"')
    .replace(/opacity="0\.2"/g, 'opacity="0.4"')
    .replace(/<path d="/g, '<path stroke-linejoin="round" d="')
    .replace(/(<path stroke-linejoin="round" d="[^"]*")(\/>)/g, '$1 stroke="#ffffff" stroke-width="12"$2');
  return `data:image/svg+xml;utf8,${encodeURIComponent(white)}`;
}

export const BLOCK_ICONS = {
  start: [play, "start"],
  forward: [arrowUp, "forward"],
  back: [arrowDown, "back"],
  left: [arrowLeft, "left"],
  upLeft: [arrowUpLeft, "left a little"],
  upRight: [arrowUpRight, "right a little"],
  right: [arrowRight, "right"],
  around: [arrowUTurn, "turn around"],
  song: [musicNotes, "music"],
  repeat: [repeat, "repeat"],
  wait: [timer, "timer"],
  see: [camera, "camera"],
} as const satisfies Record<string, readonly [string, string]>;

export type BlockIcon = keyof typeof BLOCK_ICONS;

/** A Blockly image field for an icon, with words for screen readers. */
export function icon(name: BlockIcon) {
  const [svg, alt] = BLOCK_ICONS[name];
  return { type: "field_image", src: dataUrl(svg), width: ICON_SIZE, height: ICON_SIZE, alt };
}

/** For blocks built in code (the Seeing blocks). */
export function iconImage(name: BlockIcon): { src: string; alt: string } {
  const [svg, alt] = BLOCK_ICONS[name];
  return { src: dataUrl(svg), alt };
}
