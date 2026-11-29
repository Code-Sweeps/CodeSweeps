import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Camera,
  Music,
  Play,
  Repeat,
  Timer,
  Undo2,
  type IconNode,
} from "lucide";

// The icons on the blocks: Lucide line icons (lucide.dev, ISC licence), drawn
// white so they sit on any block colour. Blockly shows them as images, so
// each one is turned into a small SVG data URL here, with no browser needed.

export const ICON_SIZE = 22;

function dataUrl(node: IconNode): string {
  const shapes = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(" ");
      return `<${tag} ${a}/>`;
    })
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" ` +
    `stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** A Blockly image field for an icon, with words for screen readers. */
export function iconField(node: IconNode, alt: string) {
  return { type: "field_image", src: dataUrl(node), width: ICON_SIZE, height: ICON_SIZE, alt };
}

export const BLOCK_ICONS = {
  start: [Play, "start"],
  forward: [ArrowUp, "forward"],
  back: [ArrowDown, "back"],
  left: [ArrowLeft, "left"],
  upLeft: [ArrowUpLeft, "left a little"],
  upRight: [ArrowUpRight, "right a little"],
  right: [ArrowRight, "right"],
  around: [Undo2, "turn around"],
  song: [Music, "music"],
  repeat: [Repeat, "repeat"],
  wait: [Timer, "timer"],
  see: [Camera, "camera"],
} as const satisfies Record<string, readonly [IconNode, string]>;

export type BlockIcon = keyof typeof BLOCK_ICONS;

export const icon = (name: BlockIcon) => {
  const [node, alt] = BLOCK_ICONS[name];
  return iconField(node, alt);
};

/** For blocks built in code (the Seeing blocks). */
export function iconImage(name: BlockIcon): { src: string; alt: string } {
  const [node, alt] = BLOCK_ICONS[name];
  return { src: dataUrl(node), alt };
}
