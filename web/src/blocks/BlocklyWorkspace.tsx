import { useEffect, useRef } from "react";
import * as Blockly from "blockly";
import { defineBlocks } from "./blocks";
import { starterProgram, toolbox } from "./toolbox";

interface Props {
  /** Called once the workspace exists, so the parent can generate code from it. */
  onReady: (workspace: Blockly.WorkspaceSvg) => void;
  /** Extra inject options from the app shell, e.g. a theme or zoom level. */
  options?: Blockly.BlocklyOptions;
}

export default function BlocklyWorkspace({ onReady, options }: Props) {
  const divRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!divRef.current) return;
    defineBlocks();
    const workspace = Blockly.inject(divRef.current, {
      toolbox,
      renderer: "zelos", // Scratch-style blocks
      media: "/blockly-media/", // served locally so it works offline in class
      trashcan: true,
      zoom: { controls: true, wheel: true, startScale: 0.9, maxScale: 2, minScale: 0.5 },
      move: { scrollbars: true, drag: true, wheel: false },
      grid: { spacing: 32, length: 2, colour: "#e3e8ef", snap: true },
      ...options,
    });
    playClickOnDrop(workspace);
    resetToTopLeft(workspace);
    Blockly.serialization.workspaces.load(starterProgram, workspace);
    onReady(workspace);
    // Blockly sizes each block for the font it has when it draws. If the
    // rounded font arrives later (slow first load, some browsers), the text
    // would spill past its block, so measure and draw again once it's in.
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    const redraw = () => remeasure(workspace);
    fonts?.addEventListener("loadingdone", redraw);
    return () => {
      fonts?.removeEventListener("loadingdone", redraw);
      workspace.dispose();
    };
  }, [onReady, options]);

  return <div ref={divRef} className="blockly-area" />;
}

/**
 * Blockly plays a soft "plop" when a block is dropped on empty canvas. Kids
 * found it odd, so play the snap click there too. The pull-apart pop and the
 * trash crunch stay. Remapped at play time, because the sounds load in the
 * background and a replacement file could be overwritten by the default.
 */
function playClickOnDrop(workspace: Blockly.WorkspaceSvg) {
  const audio = workspace.getAudioManager();
  const play = audio.play.bind(audio);
  audio.play = (name, volume) => play(name === "drop" ? "click" : name, volume);
}

/**
 * The zoom controls' reset button sets the start zoom and then centres the
 * blocks. Kids build from the top-left, so line the blocks up with the top-left
 * corner instead (a little in from the edge), where they start.
 */
function resetToTopLeft(workspace: Blockly.WorkspaceSvg) {
  const PAD = 24; // px between the blocks and the edge of the view
  workspace.scrollCenter = () => {
    if (!workspace.isMovable()) return;
    const box = workspace.getBlocksBoundingBox();
    const empty = workspace.getTopBlocks(false).length === 0;
    const left = empty ? 0 : box.left;
    const top = empty ? 0 : box.top;
    workspace.scroll(PAD - left * workspace.scale, PAD - top * workspace.scale);
  };
}

/** Measure every block's text again and redraw, and rebuild the open toolbox menu. */
function remeasure(workspace: Blockly.WorkspaceSvg) {
  if (!workspace.rendered) return;
  for (const block of workspace.getAllBlocks(false)) {
    for (const input of block.inputList) for (const field of input.fieldRow) field.forceRerender();
  }
  workspace.refreshToolboxSelection();
}
